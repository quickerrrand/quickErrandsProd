"use client";

import { useCallback, useState } from "react";
import { campusApi } from "@/lib/api/campus.api";
import { useResource } from "./use-resource";

const CAMPUS_KEY = "quickerrand-campus";
const loadCampuses = async () => (await campusApi.listCampuses()).filter((campus) => campus.isActive);

/** Active campuses from the API plus the buyer's chosen one (stored as an id only, not personal data). */
export function useCampus() {
  const { data: campuses, error, retry, loading } = useResource(loadCampuses);
  const [chosen, setChosen] = useState<string | null>(() =>
    typeof window === "undefined" ? null : window.localStorage.getItem(CAMPUS_KEY),
  );
  const campus = campuses?.find((item) => item.id === chosen) ?? campuses?.[0] ?? null;
  const setCampusId = useCallback((id: string) => {
    window.localStorage.setItem(CAMPUS_KEY, id);
    setChosen(id);
  }, []);
  return { campuses, campus, campusId: campus?.id ?? null, setCampusId, error, retry, loading };
}
