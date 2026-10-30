import { JwtService } from '@nestjs/jwt';
import { Pool } from 'pg';
import { MailService } from '../notifications/mail.service';
export declare class AuthService {
    private db;
    private jwt;
    private mailService;
    constructor(db: Pool, jwt: JwtService, mailService: MailService);
    register(dto: {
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
    }): Promise<{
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
    login(email: string, password: string): Promise<{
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
    loginByHospitalId(hospitalId: string, password?: string): Promise<{
        access_token: string;
        user: {
            id: any;
            email: any;
            name: any;
            role: any;
        };
    }>;
    validateUser(userId: string): Promise<any>;
}
