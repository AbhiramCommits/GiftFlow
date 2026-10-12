export type Role = 'customer' | 'staff';

export interface AuthUser {
  uid: string;
  email: string;
  role: Role;
}
