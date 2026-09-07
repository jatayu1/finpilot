import { NextFunction, Request, Response } from 'express';
import { list, ok } from '../common/response';
import { SummaryQueryDto } from '../dto/report.dto';
import { TransactionQueryDto } from '../dto/transaction.dto';
import * as advisorMembersService from '../services/advisorMembers.service';

export async function listClients(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await advisorMembersService.listClients(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function memberSummary(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await advisorMembersService.getMemberSummary(
        req.user!.id,
        req.params.memberId as string,
        req.query as unknown as SummaryQueryDto,
      ),
    );
  } catch (error) {
    next(error);
  }
}

export async function memberTransactions(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await advisorMembersService.listMemberTransactions(
      req.user!.id,
      req.params.memberId as string,
      req.query as unknown as TransactionQueryDto,
    );
    list(res, result.rows, result.page, result.pageSize, result.total);
  } catch (error) {
    next(error);
  }
}

export async function memberBudgets(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await advisorMembersService.listMemberBudgets(req.user!.id, req.params.memberId as string),
    );
  } catch (error) {
    next(error);
  }
}

export async function memberGoals(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await advisorMembersService.listMemberGoals(req.user!.id, req.params.memberId as string),
    );
  } catch (error) {
    next(error);
  }
}

export async function memberPortfolio(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await advisorMembersService.getMemberPortfolio(req.user!.id, req.params.memberId as string),
    );
  } catch (error) {
    next(error);
  }
}
