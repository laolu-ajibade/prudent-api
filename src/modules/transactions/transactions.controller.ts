import type { FastifyReply } from "fastify";
import type { ReqHeaders, TypedRequest } from "../../utils/zodHelper";
import type {
  CreateMilestoneInput,
  CreateRepaymentInput,
  CreateTransactionInput,
  ExportTransactionsQuery,
  ListOperationsQuery,
  ListTransactionsQuery,
  MilestoneParams,
  TransactionIdParams,
  UpdateMilestoneInput,
} from "./schema/transactions.schema";
import {
  addMilestone,
  createTransaction,
  exportTransactionsWorkbook,
  getTransactionDetail,
  listOperations,
  listTransactions,
  recordRepayment,
  updateMilestoneStatus,
} from "./services/transactions.service";

export async function listTransactionsController(
  request: TypedRequest<unknown, ListTransactionsQuery, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const data = await listTransactions(request.user, request.query);
  return reply.success(data);
}

export async function listOperationsController(
  request: TypedRequest<unknown, ListOperationsQuery, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const data = await listOperations(request.user, request.query);
  return reply.success(data);
}

export async function exportTransactionsController(
  request: TypedRequest<unknown, ExportTransactionsQuery, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const buffer = await exportTransactionsWorkbook(
    request.user,
    request.query.search,
  );
  return reply
    .header(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    .header(
      "Content-Disposition",
      'attachment; filename="prudent-transaction-register.xlsx"',
    )
    .send(buffer);
}

export async function getTransactionDetailController(
  request: TypedRequest<unknown, unknown, TransactionIdParams, ReqHeaders>,
  reply: FastifyReply,
) {
  const data = await getTransactionDetail(request.params.id, request.user);
  return reply.success(data);
}

export async function createTransactionController(
  request: TypedRequest<CreateTransactionInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const created = await createTransaction(request.body, request.user.id);
  return reply.success(created, 201);
}

export async function addMilestoneController(
  request: TypedRequest<
    CreateMilestoneInput,
    unknown,
    TransactionIdParams,
    ReqHeaders
  >,
  reply: FastifyReply,
) {
  const created = await addMilestone(
    request.params.id,
    request.body,
    request.user.id,
  );
  return reply.success(created, 201);
}

export async function updateMilestoneController(
  request: TypedRequest<
    UpdateMilestoneInput,
    unknown,
    MilestoneParams,
    ReqHeaders
  >,
  reply: FastifyReply,
) {
  const updated = await updateMilestoneStatus(
    request.params.id,
    request.params.milestoneId,
    request.body,
    request.user.id,
  );
  return reply.success(updated);
}

export async function recordRepaymentController(
  request: TypedRequest<
    CreateRepaymentInput,
    unknown,
    TransactionIdParams,
    ReqHeaders
  >,
  reply: FastifyReply,
) {
  const result = await recordRepayment(
    request.params.id,
    request.body,
    request.user.id,
  );
  return reply.success(result, 201);
}
