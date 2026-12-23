import { useEffect, useRef } from 'react';
import type { BillingMachineDto } from '@inventory/shared';

export interface BrowserHardwareCapabilities {
  webSerial: boolean;
  webUsb: boolean;
  webBluetooth: boolean;
  browserPrint: boolean;
  hidScanner: boolean;
  secureContext: boolean;
}

export function detectHardwareCapabilities(): BrowserHardwareCapabilities {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      webSerial: false,
      webUsb: false,
      webBluetooth: false,
      browserPrint: false,
      hidScanner: false,
      secureContext: false,
    };
  }
  const nav = navigator as unknown as Record<string, unknown>;
  return {
    webSerial: 'serial' in nav,
    webUsb: 'usb' in nav,
    webBluetooth: 'bluetooth' in nav,
    browserPrint: typeof window.print === 'function',
    hidScanner: true,
    secureContext: Boolean(window.isSecureContext),
  };
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function downloadBase64File(base64: string, filename: string, mimeType: string): void {
  const bytes = base64ToUint8Array(base64);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface SerialPortLike {
  open(options: {
    baudRate: number;
    dataBits?: 7 | 8;
    stopBits?: 1 | 2;
    parity?: 'none' | 'even' | 'odd';
  }): Promise<void>;
  writable: WritableStream<Uint8Array> | null;
  close(): Promise<void>;
}

interface UsbDeviceLike {
  open(): Promise<void>;
  selectConfiguration(configValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  transferOut(endpointNumber: number, data: BufferSource): Promise<unknown>;
  configuration: {
    interfaces: Array<{
      interfaceNumber: number;
      alternate: {
        endpoints: Array<{ endpointNumber: number; direction: string }>;
      };
    }>;
  } | null;
  close(): Promise<void>;
}

interface BluetoothCharacteristicLike {
  writeValue(value: BufferSource): Promise<void>;
}

interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connect(): Promise<{
      getPrimaryService(uuid: string): Promise<{
        getCharacteristic(uuid: string): Promise<BluetoothCharacteristicLike>;
      }>;
    }>;
    disconnect(): void;
  };
}

export async function sendBytesViaWebSerial(
  bytes: Uint8Array,
  machine: BillingMachineDto,
): Promise<string> {
  const serial = (navigator as unknown as { serial?: { requestPort(): Promise<SerialPortLike> } })
    .serial;
  if (!serial) {
    throw new Error(
      'Web Serial API is not supported in this browser. Use Chrome/Edge or download the raw file.',
    );
  }
  const port = await serial.requestPort();
  await port.open({
    baudRate: machine.connectionConfig.baudRate ?? 9600,
    dataBits: machine.connectionConfig.dataBits ?? 8,
    stopBits: machine.connectionConfig.stopBits ?? 1,
    parity: machine.connectionConfig.parity ?? 'none',
  });
  try {
    const writer = port.writable?.getWriter();
    if (!writer) throw new Error('Serial port is not writable.');
    await writer.write(bytes);
    writer.releaseLock();
    return `Sent ${bytes.byteLength} bytes via Web Serial (${machine.connectionConfig.baudRate ?? 9600} baud).`;
  } finally {
    await port.close();
  }
}

export async function sendBytesViaWebUsb(
  bytes: Uint8Array,
  machine: BillingMachineDto,
): Promise<string> {
  const usb = (
    navigator as unknown as {
      usb?: {
        requestDevice(options: {
          filters: Array<{ vendorId?: number; productId?: number }>;
        }): Promise<UsbDeviceLike>;
      };
    }
  ).usb;
  if (!usb) {
    throw new Error(
      'WebUSB API is not supported in this browser. Use Chrome/Edge over HTTPS or localhost.',
    );
  }
  const filter: { vendorId?: number; productId?: number } = {};
  if (machine.connectionConfig.vendorId) {
    const vid = parseInt(machine.connectionConfig.vendorId.replace(/^0x/i, ''), 16);
    if (!Number.isNaN(vid)) filter.vendorId = vid;
  }
  if (machine.connectionConfig.productId) {
    const pid = parseInt(machine.connectionConfig.productId.replace(/^0x/i, ''), 16);
    if (!Number.isNaN(pid)) filter.productId = pid;
  }
  const device = await usb.requestDevice({ filters: Object.keys(filter).length ? [filter] : [] });
  await device.open();
  try {
    if (!device.configuration) {
      await device.selectConfiguration(1);
    }
    const iface = device.configuration?.interfaces[0];
    if (!iface) throw new Error('No USB interface found on selected printer.');
    await device.claimInterface(iface.interfaceNumber);
    const outEndpoint = iface.alternate.endpoints.find((e) => e.direction === 'out');
    if (!outEndpoint) throw new Error('No bulk OUT endpoint found on selected USB device.');
    await device.transferOut(outEndpoint.endpointNumber, bytes.buffer as ArrayBuffer);
    return `Sent ${bytes.byteLength} bytes directly via WebUSB.`;
  } finally {
    await device.close();
  }
}

export async function sendBytesViaWebBluetooth(
  bytes: Uint8Array,
  machine: BillingMachineDto,
): Promise<string> {
  const bluetooth = (
    navigator as unknown as {
      bluetooth?: {
        requestDevice(options: {
          acceptAllDevices?: boolean;
          optionalServices?: string[];
        }): Promise<BluetoothDeviceLike>;
      };
    }
  ).bluetooth;
  if (!bluetooth) {
    throw new Error(
      'Web Bluetooth API is not available in this browser. Use Chrome/Edge or download the raw file.',
    );
  }
  const serviceUuid =
    machine.connectionConfig.bluetoothServiceUuid || '000018f0-0000-1000-8000-00805f9b34fb';
  const charUuid =
    machine.connectionConfig.bluetoothCharacteristicUuid || '00002af1-0000-1000-8000-00805f9b34fb';

  const device = await bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [serviceUuid],
  });
  const server = await device.gatt?.connect();
  if (!server) throw new Error('Could not open Bluetooth GATT connection.');
  try {
    const service = await server.getPrimaryService(serviceUuid);
    const characteristic = await service.getCharacteristic(charUuid);
    // Chunk into 100-byte packets for reliable BLE MTU writes on 58mm thermal printers
    const chunkSize = 100;
    for (let offset = 0; offset < bytes.byteLength; offset += chunkSize) {
      const slice = bytes.slice(offset, offset + chunkSize);
      await characteristic.writeValue(slice.buffer as ArrayBuffer);
    }
    return `Sent ${bytes.byteLength} bytes to ${device.name || 'Bluetooth printer'}.`;
  } finally {
    device.gatt?.disconnect();
  }
}

/**
 * Listens globally for USB/Bluetooth HID keyboard-wedge barcode scanners.
 * Distinguishes scanner bursts (rapid keystrokes ending in Enter) from normal typing.
 */
export function useBarcodeScannerListener(
  onScan: (barcode: string) => void,
  enabled: boolean,
  maxIntervalMs = 80,
): void {
  const bufferRef = useRef('');
  const lastTimeRef = useRef(0);
  const callbackRef = useRef(onScan);
  callbackRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      // Ignore normal typing inside form fields except dedicated barcode box
      if (isEditable && target?.getAttribute('data-barcode-input') !== 'true') {
        return;
      }

      const now = Date.now();
      const delta = now - lastTimeRef.current;
      lastTimeRef.current = now;

      if (event.key === 'Enter') {
        const scanned = bufferRef.current.trim();
        bufferRef.current = '';
        if (scanned.length >= 3) {
          event.preventDefault();
          callbackRef.current(scanned);
        }
        return;
      }

      if (event.key.length === 1) {
        if (delta > maxIntervalMs) {
          bufferRef.current = event.key;
        } else {
          bufferRef.current += event.key;
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, maxIntervalMs]);
}
