import { requestCollection, requestData, requestVoid } from './http';
import type {
  AdjustWalletInput,
  CollectionResult,
  CreateWalletInput,
  UpdateWalletInput,
  Wallet,
} from '../types';

export function listWallets(): Promise<CollectionResult<Wallet>> {
  return requestCollection({ method: 'GET', url: '/wallets' });
}

export function getWallet(id: string): Promise<Wallet> {
  return requestData({ method: 'GET', url: `/wallets/${id}` });
}

export function createWallet(input: CreateWalletInput): Promise<Wallet> {
  return requestData({ method: 'POST', url: '/wallets', data: input });
}

export function updateWallet(id: string, input: UpdateWalletInput): Promise<Wallet> {
  return requestData({ method: 'PATCH', url: `/wallets/${id}`, data: input });
}

export function deleteWallet(id: string): Promise<void> {
  return requestVoid({ method: 'DELETE', url: `/wallets/${id}` });
}

export function adjustWallet(id: string, input: AdjustWalletInput): Promise<Wallet> {
  return requestData({ method: 'POST', url: `/wallets/${id}/adjust`, data: input });
}
