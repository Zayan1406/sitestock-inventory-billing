import type { GstSupplyType } from '@inventory/shared';
import {
  calculateLineTotalPreview,
  formatScaledMoney,
  parseScaledMoney,
} from '../../lib/decimal.js';

export interface PosLineCalculation {
  gross: string;
  discountAmount: string;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  taxAmount: string;
  lineTotal: string;
}

export function computePosLinePreview(
  quantity: string,
  unitPrice: string,
  discountPercent: number,
  taxRate: number,
  supplyType: GstSupplyType,
): PosLineCalculation {
  const grossStr = calculateLineTotalPreview(quantity, unitPrice) ?? '0.00';
  const grossScaled = parseScaledMoney(grossStr) ?? 0n;
  const safeDisc = Number.isFinite(discountPercent)
    ? Math.max(0, Math.min(100, discountPercent))
    : 0;
  const discBps = BigInt(Math.round(safeDisc * 100));
  const discountScaled = (grossScaled * discBps + 5000n) / 10000n;
  const taxableScaled = grossScaled - discountScaled;

  let cgst = 0n;
  let sgst = 0n;
  let igst = 0n;
  let tax = 0n;
  if (supplyType !== 'EXEMPT' && taxRate > 0) {
    const safeTax = Math.max(0, Math.min(100, taxRate));
    const taxBps = BigInt(Math.round(safeTax * 100));
    tax = (taxableScaled * taxBps + 5000n) / 10000n;
    if (supplyType === 'INTER_STATE') {
      igst = tax;
    } else {
      cgst = tax / 2n;
      sgst = tax - cgst;
    }
  }

  return {
    gross: formatScaledMoney(grossScaled),
    discountAmount: formatScaledMoney(discountScaled),
    taxableAmount: formatScaledMoney(taxableScaled),
    cgstAmount: formatScaledMoney(cgst),
    sgstAmount: formatScaledMoney(sgst),
    igstAmount: formatScaledMoney(igst),
    taxAmount: formatScaledMoney(tax),
    lineTotal: formatScaledMoney(taxableScaled + tax),
  };
}

export function formatSignedScaledMoney(scaled: bigint): string {
  return scaled < 0n ? `-${formatScaledMoney(-scaled)}` : formatScaledMoney(scaled);
}

export function computePosTotalsPreview(
  lines: readonly PosLineCalculation[],
  autoRoundOff: boolean,
) {
  let subtotal = 0n;
  let discountTotal = 0n;
  let taxableTotal = 0n;
  let cgstTotal = 0n;
  let sgstTotal = 0n;
  let igstTotal = 0n;
  let taxTotal = 0n;

  for (const line of lines) {
    subtotal += parseScaledMoney(line.gross) ?? 0n;
    discountTotal += parseScaledMoney(line.discountAmount) ?? 0n;
    taxableTotal += parseScaledMoney(line.taxableAmount) ?? 0n;
    cgstTotal += parseScaledMoney(line.cgstAmount) ?? 0n;
    sgstTotal += parseScaledMoney(line.sgstAmount) ?? 0n;
    igstTotal += parseScaledMoney(line.igstAmount) ?? 0n;
    taxTotal += parseScaledMoney(line.taxAmount) ?? 0n;
  }

  const exactGrand = taxableTotal + taxTotal;
  let roundOff = 0n;
  if (autoRoundOff) {
    const rem = exactGrand % 100n;
    if (rem >= 50n) roundOff = 100n - rem;
    else if (rem > 0n) roundOff = -rem;
  }

  return {
    subtotal: formatScaledMoney(subtotal),
    discountTotal: formatScaledMoney(discountTotal),
    taxableTotal: formatScaledMoney(taxableTotal),
    cgstTotal: formatScaledMoney(cgstTotal),
    sgstTotal: formatScaledMoney(sgstTotal),
    igstTotal: formatScaledMoney(igstTotal),
    taxTotal: formatScaledMoney(taxTotal),
    roundOff: formatSignedScaledMoney(roundOff),
    grandTotal: formatScaledMoney(exactGrand + roundOff),
  };
}

export const PROTOCOL_LABELS: Record<string, string> = {
  BROWSER_PRINT: 'Any Printer (Browser / OS)',
  ESC_POS_NETWORK: 'LAN / Wi-Fi TCP (:9100)',
  WEB_SERIAL: 'USB-Serial / COM (Web Serial)',
  WEB_USB: 'Direct USB (WebUSB)',
  WEB_BLUETOOTH: 'Bluetooth (Web Bluetooth)',
  HTTP_WEBHOOK: 'REST Webhook / Smart POS',
  HID_SCANNER: 'Barcode Scanner (HID Wedge)',
  FILE_EXCHANGE: 'File Exchange (CSV / JSON / BIN)',
};

export const LANGUAGE_LABELS: Record<string, string> = {
  ESC_POS: 'ESC/POS Binary',
  STAR_PRNT: 'StarPRNT Binary',
  ZPL: 'Zebra ZPL II',
  CPCL: 'CPCL Mobile',
  PLAIN_TEXT: 'Plain Text',
  JSON_API: 'JSON API Payload',
  HTML_PRINT: 'Thermal / A4 HTML',
};

export const MACHINE_TYPE_LABELS: Record<string, string> = {
  THERMAL_PRINTER: 'Thermal Printer',
  POS_TERMINAL: 'POS Terminal',
  ECR_CASH_REGISTER: 'ECR Cash Register',
  DOT_MATRIX_PRINTER: 'Dot-Matrix Printer',
  LABEL_PRINTER: 'Label Printer',
  BARCODE_SCANNER: 'Barcode Scanner',
  WEIGHING_SCALE: 'Weighing Scale',
  DESKTOP_PRINTER: 'Desktop / A4 Printer',
  SOFTWARE_BRIDGE: 'Software Bridge',
};
