/** Shapes the backend returns that the whole app uses. Feature-specific types live next to their feature. */

export type Role = "patient" | "doctor" | "admin";

/** `UserOut` in backend/schemas.py. The backend may send the role in any case, so it is normalised on the way in. */
export type User = {
  id: number;
  full_name: string;
  email: string;
  role: Role;
  phone: string;
  is_email_verified: boolean;
  is_identity_verified: boolean;
  verification_status: string;
  /** Path of the person's picture on the API (for example "avatars/12?v=3"), or null: show the initials. */
  avatar_url?: string | null;
};

export type TokenResponse = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
};
