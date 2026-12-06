import type { Request, Response } from "express";
import { AuthService, AuthTokensResult } from "./auth.service";
import { RegisterDto } from "./dto/register.dto";
import { LoginDto, RefreshTokenDto } from "./dto/login.dto";
export declare class AuthController {
    private readonly authService;
    constructor(authService: AuthService);
    register(dto: RegisterDto, res: Response): Promise<AuthTokensResult>;
    login(dto: LoginDto, res: Response): Promise<AuthTokensResult>;
    refresh(dto: RefreshTokenDto, req: Request, res: Response): Promise<AuthTokensResult>;
    logout(dto: RefreshTokenDto, req: Request, res: Response): Promise<{
        success: boolean;
    }>;
    getProfile(user: any): {
        id: any;
        email: any;
        phone: any;
        fullName: any;
        roles: any;
        activeRole: any;
    };
}
