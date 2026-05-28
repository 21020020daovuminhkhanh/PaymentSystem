import { getToken } from '../utils/storage';

export const USER_API = 'http://localhost:3003';
export const ORDER_API = 'http://localhost:3001';
export const PAYMENT_API = 'http://localhost:3002';

export function getAuthConfig() {
  return {
    headers: {
      Authorization: `Bearer ${getToken()}`,
    },
  };
}
