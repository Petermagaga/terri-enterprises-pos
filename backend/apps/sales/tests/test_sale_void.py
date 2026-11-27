import pytest

from decimal import Decimal

from django.core.exceptions import ValidationError

from apps.accounts.models import User
from apps.inventory.models import (
    InventoryBalance,
    ProductPackaging,
    StockBatch,
    StockMovement,
)
from apps.inventory.services.purchase_creation import (
    create_purchase,
    add_purchase_item,
)
from apps.inventory.services.purchase_receiving import receive_purchase
from apps.products.models import Category, ProductFamily
from apps.products.services.product_creation import create_product
from apps.sales.models import Sale, SalePayment
from apps.sales.services.sale_creation import create_sale, add_sale_item
from apps.sales.services.payment_creation import add_sale_payment
from apps.sales.services.sale_completion import complete_sale
from apps.sales.services.sale_void import void_sale
from apps.suppliers.models import Supplier


pytestmark = pytest.mark.django_db


@pytest.fixture
def cashier():
    return User.objects.create_user(
        username="void_cashier",
        email="void_cashier@test.com",
        password="TestPassword123!",
        role=User.Role.CASHIER,
    )


@pytest.fixture
def owner():
    return User.objects.create_user(
        username="void_owner",
        email="void_owner@test.com",
        password="TestPassword123!",
        role=User.Role.OWNER,
    )


@pytest.fixture
def supplier():
    return Supplier.objects.create(
        name="Void Test Distributors",
        phone="0712345678",
    )


@pytest.fixture
def product():
    category = Category.objects.create(name="Void Test Groceries")
    family = ProductFamily.objects.create(name="Void Test Oil")

    return create_product(
        name="Void Test Cooking Oil",
        product_family=family,
        category=category,
        size_value=1000,
        size_unit="ML",
        base_unit="bottle",
        retail_price=250,
        wholesale_price=230,
    )


@pytest.fixture
def carton(product):
    return ProductPackaging.objects.create(
        product=product,
        name="Carton",
        conversion_factor=12,
        purchase_enabled=True,
        sales_enabled=True,
    )


@pytest.fixture
def stocked_product(product, carton, supplier, cashier):
    purchase = create_purchase(
        supplier=supplier,
        created_by=cashier,
        transport_cost=Decimal("0.00"),
    )

    add_purchase_item(
        purchase=purchase,
        product=product,
        packaging=carton,
        package_quantity=2,
        purchase_unit_cost=Decimal("1200.00"),
    )

    batches = receive_purchase(purchase=purchase)
    return batches[0]


@pytest.fixture
def completed_sale(product, cashier, stocked_product):
    sale = create_sale(processed_by=cashier)

    add_sale_item(
        sale=sale,
        product=product,
        pricing_type="RETAIL",
        quantity=2,
    )

    add_sale_payment(
        sale=sale,
        payment_method=SalePayment.PaymentMethod.CASH,
        amount=Decimal("500.00"),
        received_by=cashier,
    )

    return complete_sale(sale=sale)


def test_void_sale_restores_original_batch_and_inventory(
    completed_sale,
    owner,
    product,
    stocked_product,
):
    original_batch_id = stocked_product.pk
    original_receipt = completed_sale.receipt_number

    original_payment_count = completed_sale.payments.count()

    original_sale_movement = StockMovement.objects.get(
        reference=original_receipt,
        movement_type=StockMovement.MovementType.SALE,
    )

    assert original_sale_movement.quantity == Decimal("2.000")

    voided_sale = void_sale(
        sale=completed_sale,
        voided_by=owner,
        reason="Customer transaction entered incorrectly.",
    )

    voided_sale.refresh_from_db()
    stocked_product.refresh_from_db()

    balance = InventoryBalance.objects.get(product=product)

    assert voided_sale.status == Sale.Status.VOIDED
    assert voided_sale.voided_by == owner
    assert voided_sale.voided_at is not None
    assert voided_sale.void_reason == (
        "Customer transaction entered incorrectly."
    )

    # The exact original batch is restored.
    assert stocked_product.pk == original_batch_id
    assert stocked_product.remaining_quantity == Decimal("24.000")

    # The product balance agrees with the restored batch.
    assert balance.quantity_on_hand == Decimal("24.000")

    # Original sale movement remains unchanged.
    assert StockMovement.objects.filter(
        reference=original_receipt,
        movement_type=StockMovement.MovementType.SALE,
    ).count() == 1

    # A separate inbound movement records the restoration.
    restoration = StockMovement.objects.get(
        reference=original_receipt,
        movement_type=StockMovement.MovementType.SALE_VOID,
    )

    assert restoration.product == product
    assert restoration.stock_batch_id == original_batch_id
    assert restoration.direction == StockMovement.Direction.IN
    assert restoration.quantity == Decimal("2.000")
    assert restoration.created_by == owner
    assert "Customer transaction entered incorrectly." in restoration.notes

    # Original payment is preserved; voiding is not a cash refund.
    assert voided_sale.payments.count() == original_payment_count
    assert voided_sale.payments.get().amount == Decimal("500.00")


def test_void_sale_rejects_duplicate_attempt(
    completed_sale,
    owner,
    product,
):
    void_sale(
        sale=completed_sale,
        voided_by=owner,
        reason="Duplicate protection test.",
    )

    with pytest.raises(ValidationError, match="already been voided"):
        void_sale(
            sale=completed_sale,
            voided_by=owner,
            reason="Trying to void it again.",
        )

    assert StockMovement.objects.filter(
        reference=completed_sale.receipt_number,
        movement_type=StockMovement.MovementType.SALE_VOID,
    ).count() == 1

    assert InventoryBalance.objects.get(
        product=product
    ).quantity_on_hand == Decimal("24.000")


@pytest.mark.parametrize("reason", ["", "   ", None])
def test_void_sale_requires_reason(
    completed_sale,
    owner,
    reason,
):
    with pytest.raises(ValidationError, match="reason is required"):
        void_sale(
            sale=completed_sale,
            voided_by=owner,
            reason=reason,
        )

    completed_sale.refresh_from_db()

    assert completed_sale.status == Sale.Status.COMPLETED
    assert completed_sale.voided_at is None


def test_cashier_cannot_void_sale(
    completed_sale,
    cashier,
    product,
    stocked_product,
):
    with pytest.raises(ValidationError, match="Only an active business owner"):
        void_sale(
            sale=completed_sale,
            voided_by=cashier,
            reason="Cashier attempted void.",
        )

    completed_sale.refresh_from_db()
    stocked_product.refresh_from_db()

    assert completed_sale.status == Sale.Status.COMPLETED
    assert stocked_product.remaining_quantity == Decimal("22.000")
    assert InventoryBalance.objects.get(
        product=product
    ).quantity_on_hand == Decimal("22.000")

    assert not StockMovement.objects.filter(
        reference=completed_sale.receipt_number,
        movement_type=StockMovement.MovementType.SALE_VOID,
    ).exists()

def test_void_sale_rolls_back_everything_if_alert_sync_fails(
    completed_sale,
    owner,
    product,
    stocked_product,
    monkeypatch,
):
    from apps.sales.services import sale_void

    receipt = completed_sale.receipt_number

    def fail_alert_sync(**kwargs):
        raise RuntimeError("Simulated alert synchronization failure.")

    monkeypatch.setattr(
        sale_void,
        "sync_product_stock_alert",
        fail_alert_sync,
    )

    with pytest.raises(
        RuntimeError,
        match="Simulated alert synchronization failure",
    ):
        void_sale(
            sale=completed_sale,
            voided_by=owner,
            reason="Testing transaction rollback.",
        )

    completed_sale.refresh_from_db()
    stocked_product.refresh_from_db()

    balance = InventoryBalance.objects.get(product=product)

    assert completed_sale.status == Sale.Status.COMPLETED
    assert completed_sale.voided_at is None
    assert completed_sale.voided_by is None
    assert completed_sale.void_reason == ""

    assert stocked_product.remaining_quantity == Decimal("22.000")
    assert balance.quantity_on_hand == Decimal("22.000")

    assert not StockMovement.objects.filter(
        reference=receipt,
        movement_type=StockMovement.MovementType.SALE_VOID,
    ).exists()


def test_void_sale_rejects_inconsistent_original_deductions(
    completed_sale,
    owner,
    product,
    stocked_product,
):
    receipt = completed_sale.receipt_number

    # Simulate corrupted historical data without editing the immutable model.
    StockMovement.objects.filter(
        reference=receipt,
        movement_type=StockMovement.MovementType.SALE,
    ).update(quantity=Decimal("3.000"))

    with pytest.raises(
        ValidationError,
        match="do not match the sale quantities",
    ):
        void_sale(
            sale=completed_sale,
            voided_by=owner,
            reason="Testing inconsistent stock history.",
        )

    completed_sale.refresh_from_db()
    stocked_product.refresh_from_db()

    assert completed_sale.status == Sale.Status.COMPLETED
    assert stocked_product.remaining_quantity == Decimal("22.000")

    assert InventoryBalance.objects.get(
        product=product
    ).quantity_on_hand == Decimal("22.000")

    assert not StockMovement.objects.filter(
        reference=receipt,
        movement_type=StockMovement.MovementType.SALE_VOID,
    ).exists()


def test_void_sale_rejects_draft_sale(owner, cashier):
    draft_sale = create_sale(processed_by=cashier)

    with pytest.raises(
        ValidationError,
        match="Only completed sales",
    ):
        void_sale(
            sale=draft_sale,
            voided_by=owner,
            reason="Draft sale should not be voided.",
        )

    draft_sale.refresh_from_db()

    assert draft_sale.status == Sale.Status.DRAFT
    assert draft_sale.voided_at is None


def test_void_sale_rejects_overlong_reason(
    completed_sale,
    owner,
    stocked_product,
    product,
):
    with pytest.raises(
        ValidationError,
        match="cannot exceed 1000 characters",
    ):
        void_sale(
            sale=completed_sale,
            voided_by=owner,
            reason="x" * 1001,
        )

    completed_sale.refresh_from_db()
    stocked_product.refresh_from_db()

    assert completed_sale.status == Sale.Status.COMPLETED
    assert stocked_product.remaining_quantity == Decimal("22.000")

    assert InventoryBalance.objects.get(
        product=product
    ).quantity_on_hand == Decimal("22.000")
