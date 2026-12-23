import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  PERMISSIONS,
  apiErrorSchema,
  billSchema,
  billingMachineSchema,
  billingSummarySchema,
  createBillSchema,
  createBillingMachineSchema,
  dispatchPrintJobSchema,
  importBillsRequestSchema,
  importBillsResponseSchema,
  listBillingMachinesResponseSchema,
  listBillsQuerySchema,
  listMachinePresetsResponseSchema,
  listPrintJobsResponseSchema,
  paginatedBillsResponseSchema,
  recordBillPaymentSchema,
  renderedReceiptResponseSchema,
  updateBillingMachineSchema,
  uuidParamSchema,
  voidBillSchema,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import type { DataStore } from '../../store/index.js';
import { createRequirePermissions } from '../auth/auth.middleware.js';
import { BILLING_MACHINE_PRESETS } from './billing-presets.js';
import {
  createBill,
  createBillingMachine,
  deleteBillingMachine,
  dispatchToBillingMachine,
  exportBillsCsv,
  getBillById,
  getBillingSummary,
  importBillsFromMachineExport,
  issueBill,
  listBillingMachines,
  listBills,
  listPrintJobs,
  recordBillPayment,
  updateBillingMachine,
  voidBill,
} from './billing.service.js';

export interface BillingRoutesOptions {
  store: DataStore;
  env: ApiEnv;
}

export async function registerBillingRoutes(
  app: FastifyInstance,
  options: BillingRoutesOptions,
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const canRead = createRequirePermissions(options.store, options.env, [PERMISSIONS.BILLS_READ]);
  const canCreate = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.BILLS_CREATE,
  ]);
  const canApprove = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.BILLS_APPROVE,
  ]);

  // Billing Summary & Export
  typedApp.get(
    '/api/v1/billing/summary',
    {
      onRequest: canRead,
      schema: {
        tags: ['Billing'],
        summary: 'Get billing revenue, receivables, GST tax, and connected machine counts',
        response: {
          200: billingSummarySchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async () => getBillingSummary(options.store),
  );

  typedApp.get(
    '/api/v1/billing/presets',
    {
      onRequest: canRead,
      schema: {
        tags: ['Billing Machines'],
        summary: 'List curated universal billing machine presets',
        response: {
          200: listMachinePresetsResponseSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async () => ({ data: [...BILLING_MACHINE_PRESETS] }),
  );

  typedApp.get(
    '/api/v1/billing/export',
    {
      onRequest: canRead,
      schema: {
        tags: ['Billing'],
        summary: 'Export billing register as CSV for accounting or external machines',
      },
    },
    async (_request, reply) => {
      const csv = exportBillsCsv(options.store);
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', 'attachment; filename="sitestock-bills.csv"')
        .send(csv);
    },
  );

  typedApp.post(
    '/api/v1/billing/import',
    {
      onRequest: canCreate,
      schema: {
        tags: ['Billing'],
        summary: 'Import bills from any external billing machine CSV or JSON export',
        body: importBillsRequestSchema,
        response: {
          200: importBillsResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) =>
      importBillsFromMachineExport(options.store, request.body, request.authUser?.id),
  );

  // Bills CRUD & Lifecycle
  typedApp.get(
    '/api/v1/bills',
    {
      onRequest: canRead,
      schema: {
        tags: ['Billing'],
        summary: 'List bills and invoices with filters, search, sorting, and pagination',
        querystring: listBillsQuerySchema,
        response: {
          200: paginatedBillsResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => listBills(options.store, request.query),
  );

  typedApp.post(
    '/api/v1/bills',
    {
      onRequest: canCreate,
      schema: {
        tags: ['Billing'],
        summary: 'Create a bill or POS sale (optionally deducting stock and recording payment)',
        body: createBillSchema,
        response: {
          201: billSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const created = await createBill(options.store, request.body, request.authUser?.id);
      return reply.status(201).send(created);
    },
  );

  typedApp.get(
    '/api/v1/bills/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Billing'],
        summary: 'Get bill details, tax breakdown, and payment history',
        params: uuidParamSchema,
        response: {
          200: billSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => getBillById(options.store, request.params.id),
  );

  typedApp.post(
    '/api/v1/bills/:id/issue',
    {
      onRequest: canApprove,
      schema: {
        tags: ['Billing'],
        summary: 'Issue a draft bill and deduct inventory stock if enabled',
        params: uuidParamSchema,
        response: {
          200: billSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request) => issueBill(options.store, request.params.id, request.authUser?.id),
  );

  typedApp.post(
    '/api/v1/bills/:id/payments',
    {
      onRequest: canCreate,
      schema: {
        tags: ['Billing'],
        summary: 'Record a partial or full payment against a bill',
        params: uuidParamSchema,
        body: recordBillPaymentSchema,
        response: {
          200: billSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request) =>
      recordBillPayment(options.store, request.params.id, request.body, request.authUser?.id),
  );

  typedApp.post(
    '/api/v1/bills/:id/void',
    {
      onRequest: canApprove,
      schema: {
        tags: ['Billing'],
        summary: 'Void a bill and automatically reverse deducted stock movements',
        params: uuidParamSchema,
        body: voidBillSchema,
        response: {
          200: billSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) =>
      voidBill(options.store, request.params.id, request.body.reason, request.authUser?.id),
  );

  typedApp.post(
    '/api/v1/bills/:id/print',
    {
      onRequest: canRead,
      schema: {
        tags: ['Billing Machines'],
        summary: 'Format and dispatch a bill receipt to any configured billing machine',
        params: uuidParamSchema,
        body: dispatchPrintJobSchema,
        response: {
          200: renderedReceiptResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const bill = getBillById(options.store, request.params.id);
      return dispatchToBillingMachine(
        options.store,
        request.body.machineId,
        bill,
        request.body,
        request.authUser?.id,
      );
    },
  );

  // Universal Billing Machines
  typedApp.get(
    '/api/v1/billing/machines',
    {
      onRequest: canRead,
      schema: {
        tags: ['Billing Machines'],
        summary: 'List all configured billing machines, printers, scanners, and bridges',
        response: {
          200: listBillingMachinesResponseSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async () => ({ data: listBillingMachines(options.store) }),
  );

  typedApp.post(
    '/api/v1/billing/machines',
    {
      onRequest: canCreate,
      schema: {
        tags: ['Billing Machines'],
        summary: 'Connect or register a new billing machine profile',
        body: createBillingMachineSchema,
        response: {
          201: billingMachineSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const machine = createBillingMachine(options.store, request.body);
      return reply.status(201).send(machine);
    },
  );

  typedApp.patch(
    '/api/v1/billing/machines/:id',
    {
      onRequest: canCreate,
      schema: {
        tags: ['Billing Machines'],
        summary: 'Update a billing machine profile or receipt template',
        params: uuidParamSchema,
        body: updateBillingMachineSchema,
        response: {
          200: billingMachineSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => updateBillingMachine(options.store, request.params.id, request.body),
  );

  typedApp.delete(
    '/api/v1/billing/machines/:id',
    {
      onRequest: canApprove,
      schema: {
        tags: ['Billing Machines'],
        summary: 'Remove a billing machine profile',
        params: uuidParamSchema,
        response: {
          204: z.undefined(),
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      deleteBillingMachine(options.store, request.params.id);
      return reply.status(204).send();
    },
  );

  typedApp.post(
    '/api/v1/billing/machines/:id/test-print',
    {
      onRequest: canCreate,
      schema: {
        tags: ['Billing Machines'],
        summary: 'Send or preview a diagnostic test receipt on a billing machine',
        params: uuidParamSchema,
        response: {
          200: renderedReceiptResponseSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) =>
      dispatchToBillingMachine(
        options.store,
        request.params.id,
        null,
        { jobType: 'TEST_PRINT', mode: 'AUTO' },
        request.authUser?.id,
      ),
  );

  typedApp.post(
    '/api/v1/billing/machines/:id/drawer-kick',
    {
      onRequest: canCreate,
      schema: {
        tags: ['Billing Machines'],
        summary: 'Send an ESC/POS cash drawer kick pulse to a billing machine',
        params: uuidParamSchema,
        response: {
          200: renderedReceiptResponseSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) =>
      dispatchToBillingMachine(
        options.store,
        request.params.id,
        null,
        { jobType: 'DRAWER_KICK', mode: 'AUTO' },
        request.authUser?.id,
      ),
  );

  typedApp.get(
    '/api/v1/billing/print-jobs',
    {
      onRequest: canRead,
      schema: {
        tags: ['Billing Machines'],
        summary: 'List recent print, drawer kick, export, and webhook dispatch jobs',
        response: {
          200: listPrintJobsResponseSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async () => ({ data: listPrintJobs(options.store, 50) }),
  );
}
