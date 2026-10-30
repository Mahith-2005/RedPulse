import { AuthService } from './auth.service';
export declare class RegisterDto {
    email: string;
    password: string;
    name: string;
    phone?: string;
    role: string;
    bloodGroup?: string;
    lat?: number;
    lng?: number;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
}
export declare class LoginDto {
    email: string;
    password: string;
}
export declare class HospitalLoginDto {
    hospitalId: string;
    password?: string;
}
export declare class AuthController {
    private authService;
    constructor(authService: AuthService);
    register(dto: RegisterDto): Promise<{
        success: boolean;
        pendingApproval: boolean;
        user: any;
        message: string;
        access_token?: undefined;
    } | {
        access_token: string;
        user: any;
        success?: undefined;
        pendingApproval?: undefined;
        message?: undefined;
    }>;
    login(dto: LoginDto): Promise<{
        access_token: string;
        user: {
            id: any;
            email: any;
            name: any;
            role: any;
            is_approved: any;
            approval_status: any;
        };
    }>;
    loginHospital(dto: HospitalLoginDto): Promise<{
        access_token: string;
        user: {
            id: any;
            email: any;
            name: any;
            role: any;
        };
    }>;
}
