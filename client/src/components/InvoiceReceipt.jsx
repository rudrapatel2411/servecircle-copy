import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  HiOutlinePrinter,
  HiOutlineArrowDownTray,
  HiOutlineXMark,
} from 'react-icons/hi2';
import './InvoiceReceipt.css';

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMoney(n) {
  const num = Number(n || 0);
  return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function fmtDate(val) {
  if (!val) return new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function normalizeMethodLabel(method) {
  if (!method) return 'Online';
  return String(method)
    .replace(/_DEMO/gi, '')
    .replace(/_/g, ' ')
    .trim();
}

function normalizeInvoiceData(invoice, type = 'customer') {
  if (!invoice) return null;

  if (type === 'b2b' || (!invoice.lineItems && invoice.totalAmountInr !== undefined)) {
    const subtotal = Number(invoice.subtotalInr || 0);
    const gst = Number(invoice.gstAmountInr ?? Math.round(subtotal * 0.18));
    const total = Number(invoice.totalAmountInr ?? subtotal + gst);
    const cgst = Math.round((gst / 2) * 100) / 100;
    const sgst = Math.round((gst - cgst) * 100) / 100;
    const isPaid = String(invoice.status || '').toUpperCase() === 'PAID';
    const org = invoice.organization || {};

    return {
      invoiceNumber: invoice.invoiceNumber || `SC-B2B-${String(invoice.id || '').slice(0, 8).toUpperCase()}`,
      referenceCode: invoice.organizationId ? `ORG-${String(invoice.organizationId).slice(0, 6).toUpperCase()}` : 'Corporate Account',
      issuedAt: invoice.issuedAt || invoice.createdAt,
      isPaid,
      statusLabel: isPaid ? 'PAID' : String(invoice.status || 'ISSUED').toUpperCase(),
      paymentMode: normalizeMethodLabel(invoice.paymentMethod || 'Corporate Settlement'),
      sacCode: '998599',
      billToName: org.name || 'Corporate Partner',
      billToSub1: org.contactName ? `Attn: ${org.contactName}${org.contactPhone ? ` (${org.contactPhone})` : ''}` : '',
      billToSub2: org.address || 'Ahmedabad, Gujarat',
      billToGstin: org.gstin || '',
      providerLabel: 'ServeCircle Enterprise Facilities Team',
      rows: [
        {
          desc: invoice.title || 'Monthly B2B Facility & Maintenance Contract',
          sac: '998599',
          amount: subtotal,
        },
      ],
      taxableSubtotal: subtotal,
      cgst,
      sgst,
      gstIncludedNote: null,
      discountAmount: 0,
      tipAmount: 0,
      grandTotal: total,
    };
  }

  // Customer service booking invoice
  const items = invoice.lineItems || {};
  const isPaid =
    String(invoice.paymentStatus || '').toUpperCase() === 'PAID' ||
    String(invoice.status || '').toUpperCase() === 'CLOSED';
  const rows = [];

  if (Number(items.baseAmount || 0) > 0) {
    rows.push({
      desc: `${invoice.serviceName || 'Home Service'}${invoice.serviceTier ? ` (${String(invoice.serviceTier).toUpperCase()})` : ''}`,
      sac: '998599',
      amount: Number(items.baseAmount),
    });
  }
  if (Number(items.requirementsDelta || 0) > 0) {
    rows.push({
      desc: 'Scope & Configuration Adjustment',
      sac: '998599',
      amount: Number(items.requirementsDelta),
    });
  }
  if (Number(items.extraWorkAmount || 0) > 0) {
    const approvedQuotes = Array.isArray(invoice.approvedQuotations) ? invoice.approvedQuotations : [];
    const quoteLabels = approvedQuotes
      .flatMap((q) => (Array.isArray(q.items) ? q.items : []))
      .map((it) => it.label)
      .filter(Boolean);
    rows.push({
      desc: quoteLabels.length
        ? `Approved Extra Parts & Work (${quoteLabels.join(', ')})`
        : 'Approved Extra Parts & Inspection Work',
      sac: '998599',
      amount: Number(items.extraWorkAmount),
    });
  }
  if (Number(items.visitingFeeAmount || 0) > 0) {
    rows.push({
      desc: 'Specialist Visiting & Inspection Fee',
      sac: '998599',
      amount: Number(items.visitingFeeAmount),
    });
  }
  if (Number(items.platformFee || 0) > 0) {
    rows.push({
      desc: 'Platform & Convenience Fee (incl. GST)',
      sac: '998599',
      amount: Number(items.platformFee),
    });
  }
  if (rows.length === 0) {
    rows.push({
      desc: invoice.serviceName || 'Home Service',
      sac: '998599',
      amount: Number(items.grandTotal || 0),
    });
  }

  const gstInFee = Number(items.gstIncludedInFee || 0);
  const cgst = Math.round((gstInFee / 2) * 100) / 100;
  const sgst = Math.round((gstInFee - cgst) * 100) / 100;
  const completedPay = Array.isArray(invoice.payments)
    ? invoice.payments.find((p) => String(p.status).toUpperCase() === 'PAID')
    : null;

  return {
    invoiceNumber: invoice.invoiceNumber || `INV-${invoice.bookingCode || 'SC'}`,
    referenceCode: invoice.bookingCode || '',
    issuedAt: invoice.issuedAt,
    isPaid,
    statusLabel: isPaid ? 'PAID' : String(invoice.paymentStatus || 'PENDING').toUpperCase(),
    paymentMode: normalizeMethodLabel(completedPay?.method || invoice.preferredPaymentMode || 'UPI'),
    sacCode: '998599',
    billToName: invoice.customer?.fullName || 'Customer',
    billToSub1: invoice.customer?.email || '',
    billToSub2: [invoice.address, invoice.city].filter(Boolean).join(', '),
    billToGstin: '',
    providerLabel: invoice.worker
      ? `${invoice.worker.fullName}${invoice.worker.workerCode ? ` (${invoice.worker.workerCode})` : ''}`
      : 'Verified ServeCircle Specialist',
    rows,
    taxableSubtotal: Number(items.taxableSubtotal || items.grandTotal || 0),
    cgst,
    sgst,
    gstIncludedNote: gstInFee > 0 ? gstInFee : null,
    discountAmount: Number(items.discountAmount || 0),
    tipAmount: Number(items.tipAmount || 0),
    grandTotal: Number(items.grandTotal || 0),
  };
}

function buildDownloadHtml(doc) {
  const rowsHtml = doc.rows
    .map(
      (r, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(r.desc)}</td>
        <td class="num">${escapeHtml(r.sac)}</td>
        <td class="num">${escapeHtml(fmtMoney(r.amount))}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>ServeCircle Tax Invoice - ${escapeHtml(doc.invoiceNumber)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; background: #f1f5f9; color: #0f172a; margin: 0; padding: 20px; }
  .actions { max-width: 720px; margin: 0 auto 12px; display: flex; justify-content: flex-end; gap: 8px; }
  .btn { padding: 8px 16px; border-radius: 6px; border: 1px solid #0f172a; background: #0f172a; color: #fff; font-weight: 700; cursor: pointer; font-size: 13px; }
  .sheet { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 28px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; }
  .brand { font-size: 20px; font-weight: 800; }
  .sub { font-size: 11.5px; color: #475569; margin-top: 3px; }
  .right { text-align: right; }
  .title { font-size: 15px; font-weight: 800; letter-spacing: 0.05em; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 14px 0; border-bottom: 1px dashed #cbd5e1; font-size: 12.5px; }
  .lbl { font-size: 10.5px; text-transform: uppercase; color: #64748b; font-weight: 700; margin-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 12.5px; }
  th { text-align: left; font-size: 11px; text-transform: uppercase; background: #f8fafc; border-top: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; padding: 8px; }
  td { padding: 8px; border-bottom: 1px solid #e2e8f0; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .totals { margin: 14px 0 0 auto; max-width: 290px; font-size: 12.5px; }
  .trow { display: flex; justify-content: space-between; margin-bottom: 5px; }
  .grand { display: flex; justify-content: space-between; font-size: 15px; font-weight: 800; border-top: 2px solid #0f172a; padding-top: 8px; margin-top: 6px; }
  .foot { margin-top: 20px; padding-top: 12px; border-top: 1px dashed #cbd5e1; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; }
  .stamp { display: inline-block; padding: 2px 8px; border: 1.5px solid ${doc.isPaid ? '#15803d' : '#b45309'}; color: ${doc.isPaid ? '#15803d' : '#b45309'}; font-weight: 800; font-size: 11px; border-radius: 4px; margin-top: 4px; }
  @media print {
    body { background: #fff; padding: 0; }
    .actions { display: none; }
    .sheet { border: none; max-width: 100%; padding: 0; }
  }
</style>
</head>
<body>
  <div class="actions"><button class="btn" onclick="window.print()">Print / Save PDF</button></div>
  <div class="sheet">
    <div class="head">
      <div>
        <div class="brand">ServeCircle</div>
        <div class="sub">ServeCircle Technologies Pvt. Ltd. · Ahmedabad, Gujarat</div>
        <div class="sub">GSTIN: 24AABCS9123K1Z5 · SAC: ${escapeHtml(doc.sacCode)}</div>
      </div>
      <div class="right">
        <div class="title">TAX INVOICE</div>
        <div class="sub">No: <strong>${escapeHtml(doc.invoiceNumber)}</strong></div>
        <div class="sub">Date: ${escapeHtml(fmtDate(doc.issuedAt))}</div>
        <div class="stamp">${escapeHtml(doc.statusLabel)}</div>
      </div>
    </div>
    <div class="grid">
      <div>
        <div class="lbl">Billed To</div>
        <div><strong>${escapeHtml(doc.billToName)}</strong></div>
        ${doc.billToSub1 ? `<div>${escapeHtml(doc.billToSub1)}</div>` : ''}
        ${doc.billToSub2 ? `<div>${escapeHtml(doc.billToSub2)}</div>` : ''}
        ${doc.billToGstin ? `<div>GSTIN: ${escapeHtml(doc.billToGstin)}</div>` : ''}
      </div>
      <div>
        <div class="lbl">Service & Payment Details</div>
        <div>Reference: <strong>${escapeHtml(doc.referenceCode || doc.invoiceNumber)}</strong></div>
        <div>Delivered By: ${escapeHtml(doc.providerLabel)}</div>
        <div>Payment Mode: ${escapeHtml(doc.paymentMode)}</div>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:40px;">#</th>
          <th>Service / Charge Description</th>
          <th class="num" style="width:80px;">SAC</th>
          <th class="num" style="width:110px;">Amount</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="totals">
      ${doc.discountAmount > 0 ? `<div class="trow"><span>Promo / Plan Discount</span><span>- ${escapeHtml(fmtMoney(doc.discountAmount))}</span></div>` : ''}
      ${doc.tipAmount > 0 ? `<div class="trow"><span>Specialist Tip</span><span>${escapeHtml(fmtMoney(doc.tipAmount))}</span></div>` : ''}
      ${doc.cgst > 0 ? `<div class="trow"><span>CGST (9%${doc.gstIncludedNote ? ' incl.' : ''})</span><span>${escapeHtml(fmtMoney(doc.cgst))}</span></div>` : ''}
      ${doc.sgst > 0 ? `<div class="trow"><span>SGST (9%${doc.gstIncludedNote ? ' incl.' : ''})</span><span>${escapeHtml(fmtMoney(doc.sgst))}</span></div>` : ''}
      <div class="grand"><span>Total Payable</span><span>${escapeHtml(fmtMoney(doc.grandTotal))}</span></div>
    </div>
    <div class="foot">
      <div>Computer-generated GST Tax Invoice · ServeCircle Home Services</div>
      <div>Authorized Signatory · ServeCircle</div>
    </div>
  </div>
</body>
</html>`;
}

function ReceiptSheet({ doc }) {
  return (
    <div className="sc-receipt-paper">
      <div className="sc-receipt-head">
        <div>
          <div className="sc-receipt-brand">ServeCircle</div>
          <div className="sc-receipt-subbrand">ServeCircle Technologies Pvt. Ltd. · Ahmedabad, Gujarat</div>
          <div className="sc-receipt-subbrand">GSTIN: 24AABCS9123K1Z5 · SAC: {doc.sacCode}</div>
        </div>
        <div className="sc-receipt-badge-box">
          <div className="sc-receipt-doc-title">TAX INVOICE</div>
          <div className="sc-receipt-subbrand">
            Invoice No: <strong>{doc.invoiceNumber}</strong>
          </div>
          <div className="sc-receipt-subbrand">Date: {fmtDate(doc.issuedAt)}</div>
          <div style={{ marginTop: '6px' }}>
            <span className={doc.isPaid ? 'sc-receipt-paid-stamp' : 'sc-receipt-due-stamp'}>
              {doc.statusLabel}
            </span>
          </div>
        </div>
      </div>

      <div className="sc-receipt-meta-grid">
        <div className="sc-receipt-meta-block">
          <h4>Billed To</h4>
          <p>
            <strong>{doc.billToName}</strong>
          </p>
          {doc.billToSub1 && <p>{doc.billToSub1}</p>}
          {doc.billToSub2 && <p>{doc.billToSub2}</p>}
          {doc.billToGstin && <p>GSTIN: {doc.billToGstin}</p>}
        </div>
        <div className="sc-receipt-meta-block">
          <h4>Service &amp; Settlement</h4>
          <p>
            Ref: <strong>{doc.referenceCode || doc.invoiceNumber}</strong>
          </p>
          <p>Specialist: {doc.providerLabel}</p>
          <p>Payment Mode: {doc.paymentMode}</p>
        </div>
      </div>

      <table className="sc-receipt-table">
        <thead>
          <tr>
            <th style={{ width: '36px' }}>#</th>
            <th>Description</th>
            <th className="num" style={{ width: '76px' }}>SAC</th>
            <th className="num" style={{ width: '104px' }}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {doc.rows.map((row, idx) => (
            <tr key={`${row.desc}-${idx}`}>
              <td>{idx + 1}</td>
              <td>{row.desc}</td>
              <td className="num">{row.sac}</td>
              <td className="num">{fmtMoney(row.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="sc-receipt-totals">
        {doc.discountAmount > 0 && (
          <div className="sc-receipt-total-row">
            <span>Discount</span>
            <span style={{ color: '#15803d', fontWeight: 700 }}>- {fmtMoney(doc.discountAmount)}</span>
          </div>
        )}
        {doc.tipAmount > 0 && (
          <div className="sc-receipt-total-row">
            <span>Specialist Tip</span>
            <span>{fmtMoney(doc.tipAmount)}</span>
          </div>
        )}
        {doc.cgst > 0 && (
          <div className="sc-receipt-total-row">
            <span>CGST (9%{doc.gstIncludedNote ? ' incl.' : ''})</span>
            <span>{fmtMoney(doc.cgst)}</span>
          </div>
        )}
        {doc.sgst > 0 && (
          <div className="sc-receipt-total-row">
            <span>SGST (9%{doc.gstIncludedNote ? ' incl.' : ''})</span>
            <span>{fmtMoney(doc.sgst)}</span>
          </div>
        )}
        <div className="sc-receipt-grand">
          <span>Grand Total</span>
          <span>{fmtMoney(doc.grandTotal)}</span>
        </div>
      </div>

      <div className="sc-receipt-footer">
        <div>Computer-generated GST Tax Invoice · ServeCircle Home Services</div>
        <div>Authorized Signatory · ServeCircle</div>
      </div>
    </div>
  );
}

/**
 * Reusable GST Tax Invoice Slip ("Parchhi") modal + Print Portal + File Download.
 * Supports both Customer Booking invoices and B2B Organization invoices.
 */
export default function InvoiceReceipt({ invoice, type = 'customer', onClose, inline = false }) {
  const doc = useMemo(() => normalizeInvoiceData(invoice, type), [invoice, type]);
  if (!doc) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleDownload = () => {
    const html = buildDownloadHtml(doc);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ServeCircle-Invoice-${doc.invoiceNumber}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const printPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <div id="sc-print-root">
            <ReceiptSheet doc={doc} />
          </div>,
          document.body
        )
      : null;

  if (inline) {
    return (
      <>
        {printPortal}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleDownload}>
              <HiOutlineArrowDownTray /> Save Receipt
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handlePrint}>
              <HiOutlinePrinter /> Print / Save PDF
            </button>
          </div>
          <ReceiptSheet doc={doc} />
        </div>
      </>
    );
  }

  return (
    <>
      {printPortal}
      <div className="sc-invoice-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Tax Invoice Receipt">
        <div className="sc-invoice-modal" onClick={(e) => e.stopPropagation()}>
          <div className="sc-invoice-toolbar">
            <div>
              <strong style={{ fontSize: '0.95rem', color: '#0f172a' }}>Tax Invoice · {doc.invoiceNumber}</strong>
            </div>
            <div className="sc-invoice-toolbar-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={handleDownload}>
                <HiOutlineArrowDownTray /> Save
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handlePrint}>
                <HiOutlinePrinter /> Print / PDF
              </button>
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close invoice"
                  style={{
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    borderRadius: '8px',
                    width: '32px',
                    height: '32px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    color: '#334155',
                  }}
                >
                  <HiOutlineXMark size={18} />
                </button>
              )}
            </div>
          </div>
          <div className="sc-invoice-scroll">
            <ReceiptSheet doc={doc} />
          </div>
        </div>
      </div>
    </>
  );
}
