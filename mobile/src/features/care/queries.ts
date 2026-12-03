import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { useApi } from "@/session/session";
import { careApi } from "./api";
import type { DoctorFilters } from "./types";

export const careKeys = {
  doctors: (filters: DoctorFilters) => ["care", "doctors", filters] as const,
  doctor: (id: number) => ["care", "doctor", id] as const,
  slots: (id: number) => ["care", "slots", id] as const,
  reviews: (id: number) => ["care", "reviews", id] as const,
  appointments: ["care", "appointments"] as const,
  payments: ["care", "payments"] as const,
  payment: (id: number) => ["care", "payment", id] as const,
};

export function useDoctors(filters: DoctorFilters) {
  const api = useApi();
  return useQuery({
    queryKey: careKeys.doctors(filters),
    queryFn: ({ signal }) => careApi.doctors(api, filters, signal),
    placeholderData: keepPreviousData, // while a new search loads, the last results stay on screen
    staleTime: 30_000,
  });
}

export function useDoctor(id: number) {
  const api = useApi();
  return useQuery({
    queryKey: careKeys.doctor(id),
    queryFn: ({ signal }) => careApi.doctor(api, id, signal),
    enabled: Number.isInteger(id) && id > 0,
  });
}

/** Open times change quickly (another patient may take one), so they are always asked for again when a screen opens. */
export function useSlots(id: number) {
  const api = useApi();
  return useQuery({
    queryKey: careKeys.slots(id),
    queryFn: ({ signal }) => careApi.slots(api, id, 14, signal),
    enabled: Number.isInteger(id) && id > 0,
    staleTime: 0,
  });
}

export function useReviews(id: number) {
  const api = useApi();
  return useQuery({
    queryKey: careKeys.reviews(id),
    queryFn: ({ signal }) => careApi.reviews(api, id, signal),
    enabled: Number.isInteger(id) && id > 0,
  });
}

export function useAppointments() {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: careKeys.appointments,
    queryFn: ({ pageParam, signal }) => careApi.appointments(api, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => {
      const next = last.offset + last.items.length;
      return next < last.total ? next : undefined;
    },
  });
}

/**
 * Every appointment. The server lists them newest first, 20 at a time, so the soonest upcoming visit can be on a later page:
 * the rest are fetched as soon as the first page arrives, before the list is sorted for the person.
 */
export function useAllAppointments() {
  const query = useAppointments();
  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = query;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage]);
  return { ...query, items: query.data?.pages.flatMap((page) => page.items) ?? [], loadingMore: Boolean(hasNextPage) };
}

export function usePayments() {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: careKeys.payments,
    queryFn: ({ pageParam, signal }) => careApi.payments(api, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => {
      const next = last.offset + last.items.length;
      return next < last.total ? next : undefined;
    },
  });
}

export function usePayment(id: number) {
  const api = useApi();
  return useQuery({
    queryKey: careKeys.payment(id),
    queryFn: ({ signal }) => careApi.payment(api, id, signal),
    enabled: Number.isInteger(id) && id > 0,
  });
}
