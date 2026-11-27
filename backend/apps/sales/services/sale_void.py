from collections import defaultdict
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from apps.inventory.models import (
    InventoryBalance,
    StockBatch,
    StockMovement,
)
from apps.inventory.services.stock_alerts import sync_product_stock_alert
from apps.products.models import Product
from apps.sales.models import Sale


ZERO = Decimal("0.000")
MAX_REASON_LENGTH = 1000


@transaction.atomic
def void_sale(*, sale, voided_by, reason):
    """
    Void a completed sale and restore its original FIFO stock deductions.

    Original sale payments and stock movements are preserved.
    Every stock restoration is recorded as a new SALE_VOID movement.
    """

    if sale.pk is None:
        raise ValidationError("The sale must be saved before it can be voided.")

    if (
        voided_by is None
        or not voided_by.is_authenticated
        or not voided_by.is_active
        or getattr(voided_by, "role", None) != "OWNER"
    ):
        raise ValidationError("Only an active business owner can void sales.")

    reason = str(reason or "").strip()

    if not reason:
        raise ValidationError("A reason is required to void this sale.")

    if len(reason) > MAX_REASON_LENGTH:
        raise ValidationError(
            f"The void reason cannot exceed {MAX_REASON_LENGTH} characters."
        )

    # Lock the sale first. This prevents two requests from voiding it together.
    try:
        locked_sale = (
            Sale.objects
            .select_for_update()
            .get(pk=sale.pk)
        )
    except Sale.DoesNotExist:
        raise ValidationError("The sale could not be found.")

    if locked_sale.status == Sale.Status.VOIDED:
        raise ValidationError("This sale has already been voided.")

    if locked_sale.status != Sale.Status.COMPLETED:
        raise ValidationError("Only completed sales can be voided.")

    if not locked_sale.receipt_number:
        raise ValidationError(
            "This sale has no receipt number. Stock was not restored."
        )

    receipt = locked_sale.receipt_number

    # Lock the original sale items.
    sale_items = list(
        locked_sale.items
        .select_for_update()
        .order_by("product_id", "id")
    )

    if not sale_items:
        raise ValidationError("This sale has no items to restore.")

    expected_by_product = defaultdict(lambda: ZERO)

    for item in sale_items:
        expected_by_product[item.product_id] += item.base_quantity

    # Find the immutable stock deductions belonging to this receipt.
    original_movements = list(
        StockMovement.objects
        .select_for_update()
        .filter(
            reference=receipt,
            movement_type=StockMovement.MovementType.SALE,
            direction=StockMovement.Direction.OUT,
        )
        .order_by("product_id", "stock_batch_id", "id")
    )

    if not original_movements:
        raise ValidationError(
            "No original stock deductions were found for this sale. "
            "Stock was not restored."
        )

    if (
        StockMovement.objects
        .filter(
            reference=receipt,
            movement_type=StockMovement.MovementType.SALE_VOID,
        )
        .exists()
    ):
        raise ValidationError(
            "Stock restoration records already exist for this receipt. "
            "Please investigate before retrying."
        )

    deducted_by_product = defaultdict(lambda: ZERO)
    restore_by_batch = defaultdict(lambda: ZERO)

    for movement in original_movements:
        if movement.stock_batch_id is None:
            raise ValidationError(
                "An original stock deduction has no batch reference. "
                "Stock was not restored."
            )

        deducted_by_product[movement.product_id] += movement.quantity
        restore_by_batch[movement.stock_batch_id] += movement.quantity

    product_ids = sorted(expected_by_product.keys())

    if set(product_ids) != set(deducted_by_product.keys()):
        raise ValidationError(
            "Original stock deductions do not match the products in this sale. "
            "Stock was not restored."
        )

    for product_id, expected_quantity in expected_by_product.items():
        if deducted_by_product[product_id] != expected_quantity:
            raise ValidationError(
                "Original stock deductions do not match the sale quantities. "
                "Stock was not restored."
            )

    # Lock products, then balances, then batches.
    products = list(
        Product.objects
        .select_for_update()
        .filter(pk__in=product_ids)
        .order_by("id")
    )

    products_by_id = {product.pk: product for product in products}

    if set(products_by_id) != set(product_ids):
        raise ValidationError(
            "One or more products from this sale could not be found."
        )

    balances = list(
        InventoryBalance.objects
        .select_for_update()
        .filter(product_id__in=product_ids)
        .order_by("product_id")
    )

    balances_by_product = {
        balance.product_id: balance for balance in balances
    }

    if set(balances_by_product) != set(product_ids):
        raise ValidationError(
            "An inventory balance is missing. Stock was not restored."
        )

    batches = list(
        StockBatch.objects
        .select_for_update()
        .filter(product_id__in=product_ids)
        .order_by("product_id", "received_at", "id")
    )

    batches_by_id = {batch.pk: batch for batch in batches}

    current_batch_totals = defaultdict(lambda: ZERO)

    for batch in batches:
        current_batch_totals[batch.product_id] += batch.remaining_quantity

    # Check current inventory consistency before changing anything.
    for product_id in product_ids:
        if (
            current_batch_totals[product_id]
            != balances_by_product[product_id].quantity_on_hand
        ):
            raise ValidationError(
                "Inventory balance does not match stock batches for "
                f"product ID {product_id}. Stock was not restored."
            )

    # Check that every original batch still exists and can accept restoration.
    for batch_id, restore_quantity in restore_by_batch.items():
        batch = batches_by_id.get(batch_id)

        if batch is None:
            raise ValidationError(
                "An original stock batch could not be found. "
                "Stock was not restored."
            )

        if batch.remaining_quantity + restore_quantity > batch.received_quantity:
            raise ValidationError(
                "Restoring this sale would exceed the original received "
                f"quantity for stock batch {batch_id}. Stock was not restored."
            )

    # Restore each deduction to its exact original FIFO batch.
    notes = (
        f"Stock restored for voided sale {receipt}. "
        f"Reason: {reason}"
    )

    for movement in original_movements:
        batch = batches_by_id[movement.stock_batch_id]

        batch.remaining_quantity += movement.quantity
        batch.save(update_fields=["remaining_quantity"])

        StockMovement.objects.create(
            product_id=movement.product_id,
            stock_batch=batch,
            movement_type=StockMovement.MovementType.SALE_VOID,
            direction=StockMovement.Direction.IN,
            quantity=movement.quantity,
            unit_cost=(
                movement.unit_cost
                if movement.unit_cost is not None
                else batch.landed_unit_cost
            ),
            reference=receipt,
            notes=notes,
            created_by=voided_by,
        )

    # Update inventory balances and synchronize persistent alerts.
    for product_id in product_ids:
        balance = balances_by_product[product_id]
        restored_quantity = deducted_by_product[product_id]

        balance.quantity_on_hand += restored_quantity
        balance.save(update_fields=["quantity_on_hand", "updated_at"])

        sync_product_stock_alert(
            product=products_by_id[product_id],
            quantity_on_hand=balance.quantity_on_hand,
        )

    # Preserve payments and original sale details; change only void audit data.
    locked_sale.status = Sale.Status.VOIDED
    locked_sale.voided_by = voided_by
    locked_sale.voided_at = timezone.now()
    locked_sale.void_reason = reason

    locked_sale.save(
        update_fields=[
            "status",
            "voided_by",
            "voided_at",
            "void_reason",
        ]
    )

    return locked_sale
