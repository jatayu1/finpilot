import { NextFunction, Request, Response } from 'express';
import { ok } from '../common/response';
import { MonthlyPlanQueryDto } from '../dto/monthlyPlan.dto';
import { PortfolioKindListQueryDto } from '../dto/portfolio.dto';
import * as portfolioKindService from '../services/portfolioKind.service';
import * as portfolioService from '../services/portfolio.service';

export async function listKinds(req: Request, res: Response, next: NextFunction) {
  try {
    const query = req.query as unknown as PortfolioKindListQueryDto;
    ok(res, await portfolioKindService.listForOwner(req.user!.id, query.scope));
  } catch (error) {
    next(error);
  }
}

export async function createKind(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await portfolioKindService.create(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function updateKind(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await portfolioKindService.update(req.user!.id, req.params.id as string, req.body));
  } catch (error) {
    next(error);
  }
}

export async function removeKind(req: Request, res: Response, next: NextFunction) {
  try {
    const id = req.params.id as string;
    await portfolioKindService.remove(req.user!.id, id);
    ok(res, { id, deleted: true });
  } catch (error) {
    next(error);
  }
}

export async function snapshot(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await portfolioService.snapshotForOwner(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function summary(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await portfolioService.summaryForOwner(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function listAssets(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await portfolioService.listAssetsForOwner(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function getAsset(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await portfolioService.getAssetForOwner(req.user!.id, req.params.id as string));
  } catch (error) {
    next(error);
  }
}

export async function createAsset(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await portfolioService.createAsset(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function updateAsset(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await portfolioService.updateAsset(req.user!.id, req.params.id as string, req.body));
  } catch (error) {
    next(error);
  }
}

export async function removeAsset(req: Request, res: Response, next: NextFunction) {
  try {
    const id = req.params.id as string;
    await portfolioService.removeAsset(req.user!.id, id);
    ok(res, { id, deleted: true });
  } catch (error) {
    next(error);
  }
}

export async function listLiabilities(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await portfolioService.listLiabilitiesForOwner(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function getLiability(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await portfolioService.getLiabilityForOwner(req.user!.id, req.params.id as string));
  } catch (error) {
    next(error);
  }
}

export async function createLiability(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await portfolioService.createLiability(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function updateLiability(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await portfolioService.updateLiability(req.user!.id, req.params.id as string, req.body),
    );
  } catch (error) {
    next(error);
  }
}

export async function createLiabilityPayment(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await portfolioService.createLiabilityPayment(
        req.user!.id,
        req.params.id as string,
        req.body,
      ),
      201,
    );
  } catch (error) {
    next(error);
  }
}

export async function listLiabilityPayments(req: Request, res: Response, next: NextFunction) {
  try {
    const query = req.query as unknown as MonthlyPlanQueryDto;
    ok(
      res,
      await portfolioService.listLiabilityPaymentsForOwner(
        req.user!.id,
        req.params.id as string,
        query.month,
      ),
    );
  } catch (error) {
    next(error);
  }
}

export async function reverseLiabilityPayment(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await portfolioService.reverseLiabilityPayment(
        req.user!.id,
        req.params.id as string,
        req.params.transactionId as string,
      ),
    );
  } catch (error) {
    next(error);
  }
}

export async function removeLiability(req: Request, res: Response, next: NextFunction) {
  try {
    const id = req.params.id as string;
    await portfolioService.removeLiability(req.user!.id, id);
    ok(res, { id, deleted: true });
  } catch (error) {
    next(error);
  }
}
