"use client";

import { campusApi } from "@/lib/api/campus.api";
import { useResource } from "./use-resource";

const loadAddresses = () => campusApi.listSavedAddresses();

export function useSavedAddresses(enabled = true) {
  const { data: addresses, error, retry } = useResource(enabled ? loadAddresses : null);
  const defaultAddress = addresses?.find((address) => address.isDefault) ?? addresses?.[0] ?? null;
  return { addresses, defaultAddress, error, reload: retry };
}
