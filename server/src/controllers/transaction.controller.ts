import { NextFunction, Request, Response } from 'express';
import { NotFoundError, ValidationError } from '../common/AppError';
import { list as listResponse, ok } from '../common/response';
import { TransactionQueryDto } from '../dto/transaction.dto';
import { normalizeReceiptImage, receiptPublicUrl } from '../middlewares/upload';
import { localStorageService } from '../services/localStorage.service';
import * as transactionService from '../services/transaction.service';

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await transactionService.listForOwner(
      req.user!.id,
      req.query as unknown as TransactionQueryDto,
    );
    listResponse(res, result.rows, result.page, result.pageSize, result.total);
  } catch (error) {
    next(error);
  }
}

export async function get(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await transactionService.getForOwner(req.user!.id, req.params.id as string));
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await transactionService.create(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await transactionService.update(req.user!.id, req.params.id as string, req.body));
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    await transactionService.remove(req.user!.id, req.params.id as string);
    ok(res, { id: req.params.id, deleted: true });
  } catch (error) {
    next(error);
  }
}

export async function uploadReceipt(req: Request, res: Response, next: NextFunction) {
  if (!req.file) return next(new ValidationError('A receipt image is required.'));
  const file = req.file;
  let attached = false;

  try {
    await normalizeReceiptImage(file);
    const fileUrl = receiptPublicUrl(file.filename);
    const transaction = await transactionService.attachReceipt(
      req.user!.id,
      req.params.id as string,
      fileUrl,
    );
    attached = true;
    ok(res, transaction);
  } catch (error) {
    // Multer writes before the service checks ownership. Remove that just-written file if the
    // transaction is missing/foreign or the database update fails, so failed requests leave no orphan.
    if (!attached) {
      try {
        await localStorageService.remove(file.path);
      } catch (cleanupError) {
        console.error('Failed to clean up rejected receipt upload:', cleanupError);
      }
    }
    next(error);
  }
}

export async function getReceipt(req: Request, res: Response, next: NextFunction) {
  try {
    const storageUrl = await transactionService.getReceiptStorageUrlForOwner(
      req.user!.id,
      req.params.id as string,
    );
    const filePath = await localStorageService.existingFilePath(storageUrl);
    if (!filePath) throw new NotFoundError('Receipt not found.');

    res.set({
      'Cache-Control': 'private, no-store',
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
    });
    res.sendFile(filePath, (error) => {
      if (!error) return;
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const fileError = error as NodeJS.ErrnoException & { status?: number };
      next(
        fileError.code === 'ENOENT' || fileError.status === 404
          ? new NotFoundError('Receipt not found.')
          : error,
      );
    });
  } catch (error) {
    next(error);
  }
}
