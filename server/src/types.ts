// Shared types for the API server.

export type Role = 'owner' | 'cashier';
export type Currency = 'AED' | 'INR';
export type Gateway = 'stripe' | 'razorpay';

/** The logged-in user, as carried in the JWT cookie and on req.user. */
export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
