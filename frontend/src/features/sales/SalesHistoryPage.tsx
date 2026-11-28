
import { useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  LoaderCircle,
  Receipt,
  AlertTriangle,
  X,
} from 'lucide-react'

import { useAuth } from '../../auth/useAuth'
import { useSales, useSale, useVoidSale } from './hooks/useSales'
import { downloadReceiptPdf } from './utils/salesPdf'
import type { Sale, SaleStatus } from './sales.types'

function formatCurrency(value: number | string) {
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: 'KES',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value))
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-KE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function getStatusLabel(status: SaleStatus) {
  switch (status) {
    case 'COMPLETED':
      return 'Completed'
    case 'VOIDED':
      return 'Voided'
    default:
      return 'Draft'
  }
}

function getVoidErrorMessage(error: unknown): string | null {
  if (!error) return null

  if (typeof error === 'object' && 'response' in error) {
    const response = error.response

    if (response && typeof response === 'object' && 'data' in response) {
      const data = response.data

      if (data && typeof data === 'object') {
        if ('detail' in data && typeof data.detail === 'string') {
          return data.detail
        }

        const messages = Object.values(data).flatMap((value) => {
          if (typeof value === 'string') return [value]
          if (Array.isArray(value)) {
            return value.filter((item): item is string => typeof item === 'string')
          }
          return []
        })

        if (messages.length) return messages.join(' ')
      }
    }
  }

  return error instanceof Error
    ? error.message
    : 'Unable to void this sale. Please try again.'
}

function SaleDetails({
  sale,
  isOwner,
  isVoidDialogOpen,
  voidReason,
  onVoidReasonChange,
  onOpenVoidDialog,
  onCancelVoid,
  onConfirmVoid,
  isVoiding,
  voidError,
}: {
  sale: Sale
  isOwner: boolean
  isVoidDialogOpen: boolean
  voidReason: string
  onVoidReasonChange: (value: string) => void
  onOpenVoidDialog: () => void
  onCancelVoid: () => void
  onConfirmVoid: () => void
  isVoiding: boolean
  voidError: string | null
}) {
  return (
    <section className="sales-history-details">
      <div className="sales-history-details-header">
        <div>
          <span className="sales-history-eyebrow">TRANSACTION DETAILS</span>
          <h2>{sale.receipt_number ?? `Draft sale #${sale.id}`}</h2>
        </div>
        <span className={`sales-history-status ${sale.status.toLowerCase()}`}>
          {getStatusLabel(sale.status)}
        </span>
      </div>

      <div className="sales-history-detail-summary">
        <div>
          <span>Total amount</span>
          <strong>{formatCurrency(sale.total_amount)}</strong>
        </div>
        <div>
          <span>Processed by</span>
          <strong>User #{sale.processed_by}</strong>
        </div>
        <div>
          <span>Sale date</span>
          <strong>{formatDate(sale.completed_at ?? sale.created_at)}</strong>
        </div>
      </div>

      <div className="sales-history-section">
        <h3>Items sold</h3>

        {sale.items.length === 0 ? (
          <p className="sales-history-muted">No items recorded.</p>
        ) : (
          <div className="sales-history-table-wrapper">
            <table className="sales-history-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Quantity</th>
                  <th>Pricing</th>
                  <th>Unit price</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {sale.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.product_name_snapshot}</strong>
                      <small>{item.product_sku_snapshot}</small>
                    </td>
                    <td>
                      {item.base_quantity} {item.base_unit_snapshot}
                    </td>
                    <td>{item.pricing_type}</td>
                    <td>
                      {formatCurrency(item.selling_price_per_package)}
                    </td>
                    <td>
                      <strong>{formatCurrency(item.total_amount)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="sales-history-section">
        <h3>Payments received</h3>

        {sale.payments.length === 0 ? (
          <p className="sales-history-muted">No payments recorded.</p>
        ) : (
          <div className="sales-history-payments">
            {sale.payments.map((payment) => (
              <div key={payment.id} className="sales-history-payment">
                <div>
                  <strong>{payment.payment_method}</strong>
                  <small>
                    {payment.reference
                      ? `Reference: ${payment.reference}`
                      : 'No reference'}
                  </small>
                </div>
                <strong>{formatCurrency(payment.amount)}</strong>
              </div>
            ))}
          </div>
        )}
      </div>

      {sale.status === 'VOIDED' && (
        <section className="sales-history-void-audit">
          <div className="sales-history-void-audit-heading">
            <AlertTriangle size={18} />
            <strong>Sale voided</strong>
          </div>
          <div className="sales-history-void-audit-grid">
            <div>
              <span>Voided on</span>
              <strong>
                {sale.voided_at ? formatDate(sale.voided_at) : 'Not available'}
              </strong>
            </div>
            <div>
              <span>Voided by</span>
              <strong>{sale.voided_by_name || 'Not available'}</strong>
            </div>
          </div>
          <div className="sales-history-void-reason">
            <span>Reason</span>
            <p>{sale.void_reason || 'No reason recorded.'}</p>
          </div>
          <p className="sales-history-void-note">
            Original payment records are retained for audit. This void does not
            record a cash refund or an M-Pesa reversal.
          </p>
        </section>
      )}

      {isOwner && sale.status === 'COMPLETED' && (
        <section className="sales-history-void-actions">
          {!isVoidDialogOpen ? (
            <button
              type="button"
              className="sales-history-void-button"
              onClick={onOpenVoidDialog}
            >
              <AlertTriangle size={16} />
              Void sale
            </button>
          ) : (
            <div className="sales-history-void-dialog">
              <div className="sales-history-void-dialog-heading">
                <div>
                  <strong>Confirm sale void</strong>
                  <p>
                    This will reverse the sale and restore its original stock
                    batches. The sale record and payment history will remain.
                  </p>
                </div>
                <button
                  type="button"
                  className="sales-history-void-close"
                  onClick={onCancelVoid}
                  disabled={isVoiding}
                  aria-label="Close void sale form"
                >
                  <X size={18} />
                </button>
              </div>

              <label htmlFor="sale-void-reason">Reason for voiding</label>
              <textarea
                id="sale-void-reason"
                value={voidReason}
                onChange={(event) => onVoidReasonChange(event.target.value)}
                maxLength={1000}
                rows={3}
                placeholder="Explain why this sale must be voided..."
                disabled={isVoiding}
              />
              <div className="sales-history-void-form-footer">
                <span>{voidReason.length}/1000 characters</span>
                <div>
                  <button
                    type="button"
                    className="sales-history-void-cancel"
                    onClick={onCancelVoid}
                    disabled={isVoiding}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="sales-history-void-confirm"
                    onClick={onConfirmVoid}
                    disabled={
                      isVoiding ||
                      !voidReason.trim() ||
                      voidReason.trim().length > 1000
                    }
                  >
                    {isVoiding ? (
                      <>
                        <LoaderCircle className="spin" size={15} />
                        Voiding...
                      </>
                    ) : (
                      'Confirm void'
                    )}
                  </button>
                </div>
              </div>
              {voidError && (
                <p className="sales-history-void-error">{voidError}</p>
              )}
            </div>
          )}
        </section>
      )}

      {sale.status === 'COMPLETED' && sale.completed_at && (
        <p className="sales-history-completed">
          Completed on {formatDate(sale.completed_at)}
        </p>
      )}

      {sale.status === 'COMPLETED' && sale.receipt_number && (
        <button
          type="button"
          className="sales-back-button"
          onClick={() => void downloadReceiptPdf(sale)}
        >
          <Receipt size={17} />
          Download receipt PDF
        </button>
      )}

    </section>
  )
}

export default function SalesHistoryPage() {
  const [page, setPage] = useState(1)
  const [selectedSaleId, setSelectedSaleId] = useState<number | null>(null)
  const [isVoidDialogOpen, setIsVoidDialogOpen] = useState(false)
  const [voidReason, setVoidReason] = useState('')

  const { user } = useAuth()
  const isOwner = user?.role === 'OWNER'
  const voidSaleMutation = useVoidSale()

  const {
    data,
    isLoading,
    isError,
    error,
  } = useSales(page)

  const {
    data: selectedSale,
    isLoading: isLoadingDetails,
    isError: isDetailsError,
  } = useSale(selectedSaleId ?? 0)

  const sales = data?.results ?? []
  const totalPages = data ? Math.ceil(data.count / 20) : 0

  function handleSelectSale(saleId: number) {
    if (voidSaleMutation.isPending) return

    if (saleId !== selectedSaleId) {
      setIsVoidDialogOpen(false)
      setVoidReason('')
      voidSaleMutation.reset()
    }

    setSelectedSaleId(saleId)
  }

  function handlePageChange(nextPage: number) {
    if (voidSaleMutation.isPending) return

    setPage(nextPage)
    setSelectedSaleId(null)
    setIsVoidDialogOpen(false)
    setVoidReason('')
    voidSaleMutation.reset()
  }

  function handleConfirmVoid() {
    if (!selectedSale || !voidReason.trim()) return

    voidSaleMutation.mutate(
      {
        saleId: selectedSale.id,
        reason: voidReason.trim(),
      },
      {
        onSuccess: () => {
          setIsVoidDialogOpen(false)
          setVoidReason('')
        },
      },
    )
  }

  function handleCancelVoid() {
    if (voidSaleMutation.isPending) return
    setIsVoidDialogOpen(false)
    setVoidReason('')
  }

  const voidError = getVoidErrorMessage(voidSaleMutation.error)

  if (isLoading) {
    return (
      <div className="sales-history-state">
        <LoaderCircle className="spin" size={28} />
        <p>Loading sales history...</p>
      </div>
    )
  }

  if (isError) {
    return (
      <div className="sales-history-state sales-history-error">
        <p>Unable to load sales history.</p>
        <small>
          {error instanceof Error ? error.message : 'Please try again.'}
        </small>
      </div>
    )
  }

  return (
    <div className="sales-history-page">
      <header className="sales-history-header">
        <div>
          <span className="sales-history-eyebrow">TRANSACTIONS</span>
          <h1>Sales History</h1>
          <p>Review completed sales and their payment details.</p>
        </div>

        <div className="sales-history-count">
          <Receipt size={20} />
          <div>
            <strong>{data?.count ?? 0}</strong>
            <span>Total records</span>
          </div>
        </div>
      </header>

      <div className="sales-history-layout">
        <section className="sales-history-list-panel">
          <div className="sales-history-panel-heading">
            <div>
              <h2>Transactions</h2>
              <p>Page {page}{totalPages > 0 ? ` of ${totalPages}` : ''}</p>
            </div>
          </div>

          {sales.length === 0 ? (
            <div className="sales-history-empty">
              <Receipt size={34} />
              <strong>No sales found</strong>
              <p>Sales transactions will appear here.</p>
            </div>
          ) : (
            <div className="sales-history-list">
              {sales.map((sale) => (
                <button
                  key={sale.id}
                  type="button"
                  className={`sales-history-row ${
                    selectedSaleId === sale.id ? 'selected' : ''
                  }`}
                  onClick={() => handleSelectSale(sale.id)}
                >
                  <div className="sales-history-row-main">
                    <div>
                      <strong>
                        {sale.receipt_number ?? `Draft #${sale.id}`}
                      </strong>
                      <small>
                        {formatDate(sale.completed_at ?? sale.created_at)}
                      </small>
                    </div>
                    <span className={`sales-history-status ${sale.status.toLowerCase()}`}>
                      {getStatusLabel(sale.status)}
                    </span>
                  </div>

                  <div className="sales-history-row-footer">
                    <span>
                      {sale.items.length} item line{sale.items.length === 1 ? '' : 's'}
                    </span>
                    <strong>{formatCurrency(sale.total_amount)}</strong>
                    <Eye size={17} />
                  </div>
                </button>
              ))}
            </div>
          )}

          <div className="sales-history-pagination">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => handlePageChange(page - 1)}
            >
              <ChevronLeft size={17} />
              Previous
            </button>

            <span>
              {page} / {Math.max(totalPages, 1)}
            </span>

            <button
              type="button"
              disabled={!data?.next}
              onClick={() => handlePageChange(page + 1)}
            >
              Next
              <ChevronRight size={17} />
            </button>
          </div>
        </section>

        <section className="sales-history-detail-panel">
          {!selectedSaleId ? (
            <div className="sales-history-empty">
              <Eye size={34} />
              <strong>Select a transaction</strong>
              <p>Choose a sale to view its items and payments.</p>
            </div>
          ) : isLoadingDetails ? (
            <div className="sales-history-state">
              <LoaderCircle className="spin" size={28} />
              <p>Loading transaction details...</p>
            </div>
          ) : isDetailsError || !selectedSale ? (
            <div className="sales-history-state sales-history-error">
              Unable to load this transaction's details.
            </div>
          ) : (
            <SaleDetails
              sale={selectedSale}
              isOwner={isOwner}
              isVoidDialogOpen={isVoidDialogOpen}
              voidReason={voidReason}
              onVoidReasonChange={setVoidReason}
              onOpenVoidDialog={() => {
                voidSaleMutation.reset()
                setIsVoidDialogOpen(true)
              }}
              onCancelVoid={handleCancelVoid}
              onConfirmVoid={handleConfirmVoid}
              isVoiding={voidSaleMutation.isPending}
              voidError={voidError}
            />
          )}
        </section>
      </div>
    </div>
  )
}
