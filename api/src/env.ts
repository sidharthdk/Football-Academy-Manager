export type Role = 'admin' | 'coach';
export type UserStatus = 'invited' | 'active' | 'deactivated';

export interface AuthUser {
  id: string;
  clerkUserId: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  status: UserStatus;
  squadIds: string[];
}

export interface Bindings {
  DB: D1Database;
  APP_ENV: 'development' | 'staging' | 'production';
  FRONTEND_ORIGIN: string;
  CLERK_SECRET_KEY?: string;
  CLERK_JWT_KEY?: string;
  CLERK_WEBHOOK_SIGNING_SECRET?: string;
  DEV_LOCAL_AUTH?: string;
  DEMO_AUTH_ENABLED?: string;
  DEMO_SESSION_SECRET?: string;
  MEDIA_BUCKET?: R2Bucket;
}

export interface AppVariables {
  requestId: string;
  auth: AuthUser;
}

export interface AppEnv {
  Bindings: Bindings;
  Variables: AppVariables;
}
