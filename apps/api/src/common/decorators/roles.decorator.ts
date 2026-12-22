import { SetMetadata } from "@nestjs/common";
import { AccountRoleType } from "../../modules/auth/entities/account-role.entity";

export const ROLES_KEY = "roles";
export const Roles = (...roles: AccountRoleType[]) => SetMetadata(ROLES_KEY, roles);
// Single definition lives in public.decorator.ts; re-exported for existing imports.
export { Public } from "./public.decorator";
