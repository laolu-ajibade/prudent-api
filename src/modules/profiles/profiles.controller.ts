import type { FastifyReply } from "fastify";
import type { ReqHeaders, TypedRequest } from "../../utils/zodHelper";
import type {
  CreateInvesteeInput,
  CreateInvestorInput,
} from "./schema/profiles.schema";
import {
  createInvestee,
  createInvestor,
  listInvestees,
  listInvestors,
} from "./services/profiles.service";

export async function listInvesteesController(
  _req: TypedRequest<unknown, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const data = await listInvestees();
  return reply.success(data);
}

export async function createInvesteeController(
  request: TypedRequest<CreateInvesteeInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const created = await createInvestee(request.body, request.user.id);
  return reply.success(created, 201);
}

export async function listInvestorsController(
  _req: TypedRequest<unknown, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const data = await listInvestors();
  return reply.success(data);
}

export async function createInvestorController(
  request: TypedRequest<CreateInvestorInput, unknown, unknown, ReqHeaders>,
  reply: FastifyReply,
) {
  const created = await createInvestor(request.body, request.user.id);
  return reply.success(created, 201);
}
