/** Shapes of the notification endpoints (backend/schemas.py). */

export type Category = "appointments" | "home_visits" | "payments" | "records" | "account" | "admin";

export type NotificationItem = {
  id: number;
  kind: string;
  title: string;
  body: string;
  appointment_id: number | null;
  category: Category;
  link: string | null;
  read: boolean;
  read_at: string | null;
  at: string;
};

export type NotificationPage = {
  items: NotificationItem[];
  total: number;
  limit: number;
  offset: number;
  unread: number;
};
