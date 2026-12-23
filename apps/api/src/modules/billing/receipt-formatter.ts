import type { PrintJobType } from '@inventory/shared';
import type { Bill, BillingMachine } from '../../store/types.js';

export interface FormattedReceiptOutput {
  readonly filename: string;
  readonly mimeType: string;
  readonly textPreview: string;
  readonly rawBytes: Buffer;
  readonly jsonPayload?: Record<string, unknown>;
}

const ESC = 0x1b;
const GS = 0x1d;

function padRight(text: string, width: number): string {
  if (text.length >= width) return text.slice(0, width);
  return text + ' '.repeat(width - text.length);
}

function padLeft(text: string, width: number): string {
  if (text.length >= width) return text.slice(0, width);
  return ' '.repeat(width - text.length) + text;
}

function centerText(text: string, width: number): string {
  if (text.length >= width) return text.slice(0, width);
  const left = Math.floor((width - text.length) / 2);
  return ' '.repeat(left) + text;
}

function rowTwoCol(left: string, right: string, width: number): string {
  const maxLeft = Math.max(1, width - right.length - 1);
  const trimmedLeft = left.length > maxLeft ? left.slice(0, maxLeft) : left;
  const gap = Math.max(1, width - trimmedLeft.length - right.length);
  return trimmedLeft + ' '.repeat(gap) + right;
}

function formatInrPlain(amount: string, currencyCode: string): string {
  return `${currencyCode === 'INR' ? 'Rs.' : `${currencyCode} `}${amount}`;
}

function buildReceiptLines(
  machine: BillingMachine,
  bill: Bill | null,
  jobType: PrintJobType,
): string[] {
  const tpl = machine.templateConfig;
  const width = Math.max(
    24,
    Math.min(80, tpl.charsPerLine || (tpl.paperWidth === '58MM' ? 32 : 48)),
  );
  const sep = '-'.repeat(width);
  const dblSep = '='.repeat(width);
  const lines: string[] = [];

  lines.push(centerText(tpl.businessName.toUpperCase(), width));
  if (tpl.businessAddress) {
    lines.push(centerText(tpl.businessAddress.slice(0, width), width));
  }
  if (tpl.businessGstin) {
    lines.push(centerText(`GSTIN: ${tpl.businessGstin}`, width));
  }
  if (tpl.businessPhone) {
    lines.push(centerText(`Ph: ${tpl.businessPhone}`, width));
  }
  if (tpl.headerText) {
    lines.push(centerText(tpl.headerText, width));
  }
  lines.push(dblSep);

  if (jobType === 'DRAWER_KICK') {
    lines.push(centerText('*** CASH DRAWER OPEN PULSE ***', width));
    lines.push(rowTwoCol('Machine', machine.name.slice(0, 24), width));
    lines.push(rowTwoCol('Time', new Date().toISOString().slice(0, 19).replace('T', ' '), width));
    lines.push(sep);
    return lines;
  }

  if (jobType === 'TEST_PRINT' || !bill) {
    lines.push(centerText('UNIVERSAL MACHINE TEST RECEIPT', width));
    lines.push(sep);
    lines.push(rowTwoCol('Device', machine.name.slice(0, 26), width));
    lines.push(rowTwoCol('Model', `${machine.manufacturer} ${machine.model}`.slice(0, 26), width));
    lines.push(rowTwoCol('Protocol', machine.protocol, width));
    lines.push(rowTwoCol('Language', machine.commandLanguage, width));
    lines.push(rowTwoCol('Paper', `${tpl.paperWidth} (${width} cols)`, width));
    lines.push(rowTwoCol('Auto-Cut', tpl.autoCut ? 'ENABLED' : 'OFF', width));
    lines.push(rowTwoCol('Drawer Kick', tpl.openCashDrawer ? 'ENABLED' : 'OFF', width));
    lines.push(sep);
    lines.push(centerText('Character Width Check:', width));
    lines.push('1234567890'.repeat(Math.ceil(width / 10)).slice(0, width));
    lines.push(sep);
    lines.push(rowTwoCol('Sample Item x 2', 'Rs.840.00', width));
    lines.push(rowTwoCol('GST (18%)', 'Rs.151.20', width));
    lines.push(dblSep);
    lines.push(rowTwoCol('TEST TOTAL', 'Rs.991.20', width));
    lines.push(dblSep);
    lines.push(centerText('CONNECTION OK - READY TO BILL', width));
    lines.push(centerText(tpl.footerText.slice(0, width), width));
    return lines;
  }

  lines.push(rowTwoCol(`Bill: ${bill.billNumber}`, `Date: ${bill.billDate}`, width));
  lines.push(rowTwoCol(`Type: ${bill.billType.replace('_', ' ')}`, bill.status, width));
  lines.push(sep);
  lines.push(padRight(`Party: ${bill.partyName}`, width));
  if (bill.partyPhone) lines.push(padRight(`Phone: ${bill.partyPhone}`, width));
  if (bill.partyGstin) lines.push(padRight(`GSTIN: ${bill.partyGstin}`, width));
  if (bill.externalMachineRef) lines.push(padRight(`Ref: ${bill.externalMachineRef}`, width));
  lines.push(sep);

  const qtyCol = 7;
  const amtCol = 10;
  const itemCol = Math.max(8, width - qtyCol - amtCol - 2);
  lines.push(`${padRight('ITEM', itemCol)} ${padLeft('QTY', qtyCol)} ${padLeft('AMT', amtCol)}`);
  lines.push(sep);

  for (const item of bill.items) {
    const qtyShort = item.quantity.replace(/\.0000$/, '').replace(/(\.\d*?)0+$/, '$1');
    const name = item.description;
    if (name.length <= itemCol) {
      lines.push(
        `${padRight(name, itemCol)} ${padLeft(qtyShort, qtyCol)} ${padLeft(item.lineTotal, amtCol)}`,
      );
    } else {
      lines.push(padRight(name, width));
      lines.push(
        `${padRight(`  @${item.unitPrice}/${item.unit}`, itemCol)} ${padLeft(qtyShort, qtyCol)} ${padLeft(item.lineTotal, amtCol)}`,
      );
    }
    if (tpl.showHsnCodes && item.hsnCode) {
      lines.push(padRight(`  HSN:${item.hsnCode} GST:${item.taxRate}%`, width));
    }
  }

  lines.push(sep);
  lines.push(rowTwoCol('Subtotal', formatInrPlain(bill.subtotal, bill.currencyCode), width));
  if (bill.discountTotal !== '0.00') {
    lines.push(
      rowTwoCol('Discount', `-${formatInrPlain(bill.discountTotal, bill.currencyCode)}`, width),
    );
  }
  if (tpl.showTaxBreakdown) {
    lines.push(
      rowTwoCol('Taxable Value', formatInrPlain(bill.taxableTotal, bill.currencyCode), width),
    );
    if (bill.supplyType === 'INTER_STATE') {
      lines.push(rowTwoCol('IGST', formatInrPlain(bill.igstTotal, bill.currencyCode), width));
    } else if (bill.supplyType === 'INTRA_STATE') {
      lines.push(rowTwoCol('CGST', formatInrPlain(bill.cgstTotal, bill.currencyCode), width));
      lines.push(rowTwoCol('SGST', formatInrPlain(bill.sgstTotal, bill.currencyCode), width));
    }
  }
  if (bill.roundOff !== '0.00') {
    lines.push(rowTwoCol('Round Off', formatInrPlain(bill.roundOff, bill.currencyCode), width));
  }
  lines.push(dblSep);
  lines.push(rowTwoCol('GRAND TOTAL', formatInrPlain(bill.grandTotal, bill.currencyCode), width));
  lines.push(dblSep);

  lines.push(rowTwoCol('Paid', formatInrPlain(bill.paidAmount, bill.currencyCode), width));
  lines.push(rowTwoCol('Balance Due', formatInrPlain(bill.balanceDue, bill.currencyCode), width));
  if (bill.payments.length > 0) {
    lines.push(sep);
    for (const p of bill.payments) {
      lines.push(
        rowTwoCol(`Paid (${p.method})`, formatInrPlain(p.amount, bill.currencyCode), width),
      );
      if (p.referenceNumber) {
        lines.push(padRight(`  Ref: ${p.referenceNumber}`, width));
      }
    }
  }

  if (tpl.printQrCode && tpl.upiId && bill.balanceDue !== '0.00') {
    lines.push(sep);
    lines.push(
      centerText(`UPI: upi://pay?pa=${tpl.upiId}&am=${bill.balanceDue}`.slice(0, width), width),
    );
  } else if (tpl.printQrCode && tpl.upiId) {
    lines.push(sep);
    lines.push(centerText(`UPI: ${tpl.upiId}`, width));
  }

  lines.push(sep);
  lines.push(centerText(tpl.footerText.slice(0, width), width));
  lines.push(centerText('Powered by SiteStock Billing', width));
  return lines;
}

function buildEscPosBytes(machine: BillingMachine, lines: string[], jobType: PrintJobType): Buffer {
  const chunks: number[] = [];
  // Initialize printer (ESC @)
  chunks.push(ESC, 0x40);

  if (machine.templateConfig.openCashDrawer || jobType === 'DRAWER_KICK') {
    // RJ11 cash drawer kick pulse pin 2 (ESC p 0 25 250)
    chunks.push(ESC, 0x70, 0x00, 0x19, 0xfa);
  }

  if (jobType !== 'DRAWER_KICK') {
    if (machine.templateConfig.beepOnPrint) {
      // Buzzer beep (ESC B 2 2)
      chunks.push(ESC, 0x42, 0x02, 0x02);
    }
    // Left align (ESC a 0)
    chunks.push(ESC, 0x61, 0x00);

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? '';
      const isTitle = i === 0 || line.includes('GRAND TOTAL') || line.includes('TEST TOTAL');
      if (isTitle) chunks.push(ESC, 0x45, 0x01); // Bold on
      const encoded = Buffer.from(line + '\n', 'ascii');
      for (const byte of encoded) chunks.push(byte);
      if (isTitle) chunks.push(ESC, 0x45, 0x00); // Bold off
    }

    // Feed 3 lines before cutting
    chunks.push(0x0a, 0x0a, 0x0a);

    if (machine.templateConfig.autoCut) {
      // Partial cut (GS V 66 0)
      chunks.push(GS, 0x56, 0x42, 0x00);
    }
  }

  return Buffer.from(chunks);
}

function buildStarPrntBytes(
  machine: BillingMachine,
  lines: string[],
  jobType: PrintJobType,
): Buffer {
  const chunks: number[] = [];
  // Star initialize
  chunks.push(ESC, 0x40);
  if (machine.templateConfig.openCashDrawer || jobType === 'DRAWER_KICK') {
    chunks.push(0x07); // BEL drawer kick
  }
  if (jobType !== 'DRAWER_KICK') {
    const body = Buffer.from(lines.join('\n') + '\n\n\n', 'ascii');
    for (const b of body) chunks.push(b);
    if (machine.templateConfig.autoCut) {
      chunks.push(ESC, 0x64, 0x02); // Star partial cut
    }
  }
  return Buffer.from(chunks);
}

function buildZpl(lines: string[], title: string): string {
  const out: string[] = ['^XA', '^CF0,24'];
  let y = 30;
  out.push(`^FO30,${y}^FD${title.replace(/\^|~/g, '')}^FS`);
  y += 38;
  for (const line of lines.slice(0, 32)) {
    const safe = line.replace(/\^|~/g, '').trimEnd();
    if (safe) {
      out.push(`^FO30,${y}^A0N,20,20^FD${safe}^FS`);
      y += 26;
    }
  }
  out.push('^XZ');
  return out.join('\n');
}

function buildCpcl(lines: string[]): string {
  const height = Math.max(240, lines.length * 28 + 80);
  const out: string[] = [`! 0 200 200 ${height} 1`, 'PW 384'];
  let y = 20;
  for (const line of lines) {
    out.push(`TEXT 7 0 10 ${y} ${line.trimEnd()}`);
    y += 24;
  }
  out.push('FORM', 'PRINT');
  return out.join('\r\n');
}

export function formatReceiptForMachine(
  machine: BillingMachine,
  bill: Bill | null,
  jobType: PrintJobType = 'RECEIPT_PRINT',
): FormattedReceiptOutput {
  const lines = buildReceiptLines(machine, bill, jobType);
  const textPreview = lines.join('\n');
  const safeBase = bill ? bill.billNumber.toLowerCase() : jobType.toLowerCase();

  switch (machine.commandLanguage) {
    case 'ESC_POS': {
      const rawBytes = buildEscPosBytes(machine, lines, jobType);
      return {
        filename: `${safeBase}.escpos.bin`,
        mimeType: 'application/octet-stream',
        textPreview,
        rawBytes,
      };
    }
    case 'STAR_PRNT': {
      const rawBytes = buildStarPrntBytes(machine, lines, jobType);
      return {
        filename: `${safeBase}.star.bin`,
        mimeType: 'application/octet-stream',
        textPreview,
        rawBytes,
      };
    }
    case 'ZPL': {
      const zpl = buildZpl(lines, bill?.billNumber ?? 'SITEST-TEST');
      return {
        filename: `${safeBase}.zpl`,
        mimeType: 'text/plain; charset=utf-8',
        textPreview: zpl,
        rawBytes: Buffer.from(zpl, 'utf-8'),
      };
    }
    case 'CPCL': {
      const cpcl = buildCpcl(lines);
      return {
        filename: `${safeBase}.cpcl`,
        mimeType: 'text/plain; charset=utf-8',
        textPreview: cpcl,
        rawBytes: Buffer.from(cpcl, 'utf-8'),
      };
    }
    case 'JSON_API': {
      const jsonPayload: Record<string, unknown> = {
        event: jobType,
        generatedAt: new Date().toISOString(),
        machine: {
          id: machine.id,
          name: machine.name,
          manufacturer: machine.manufacturer,
          model: machine.model,
          protocol: machine.protocol,
        },
        business: {
          name: machine.templateConfig.businessName,
          gstin: machine.templateConfig.businessGstin,
          address: machine.templateConfig.businessAddress,
          phone: machine.templateConfig.businessPhone,
          upiId: machine.templateConfig.upiId,
        },
        bill: bill ?? null,
        textReceipt: textPreview,
      };
      const serialized = JSON.stringify(jsonPayload, null, 2);
      return {
        filename: `${safeBase}.json`,
        mimeType: 'application/json; charset=utf-8',
        textPreview: serialized,
        rawBytes: Buffer.from(serialized, 'utf-8'),
        jsonPayload,
      };
    }
    case 'PLAIN_TEXT':
    case 'HTML_PRINT':
    default: {
      return {
        filename: `${safeBase}.txt`,
        mimeType: 'text/plain; charset=utf-8',
        textPreview,
        rawBytes: Buffer.from(textPreview, 'utf-8'),
      };
    }
  }
}
