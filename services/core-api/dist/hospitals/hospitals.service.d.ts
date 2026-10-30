import { Pool } from 'pg';
import { NotificationsService } from '../notifications/notifications.service';
export declare class HospitalsService {
    private db;
    private notificationsService;
    constructor(db: Pool, notificationsService: NotificationsService);
    findAll(): Promise<any[]>;
    findById(id: string): Promise<any>;
    findByUserId(userId: string): Promise<any>;
    getDashboardData(hospitalId: string): Promise<{
        hospital: any;
        activeRequests: any[];
        recentResponses: any[];
    }>;
    updateBloodStock(hospitalId: string, stock: Record<string, number>): Promise<{
        success: boolean;
        stock: {
            [x: string]: number;
        };
        autoFulfilled: boolean;
    } | {
        success: boolean;
        stock: Record<string, number>;
        autoFulfilled?: undefined;
    }>;
    searchStockAcrossHospitals(dto: {
        bloodGroup: string;
        unitsNeeded?: number;
        lat: number;
        lng: number;
        excludeHospitalId?: string;
    }): Promise<any[]>;
    recordStockTransaction(hospitalId: string, bloodGroup: string, quantity: number, type: string, notes?: string, referenceId?: string, createdBy?: string): Promise<any>;
    createHospital(dto: {
        name: string;
        address?: string;
        city?: string;
        state?: string;
        pincode?: string;
        lat: number;
        lng: number;
        contactPhone?: string;
        bloodStock?: Record<string, number>;
    }): Promise<any>;
    updateHospital(id: string, dto: {
        name?: string;
        address?: string;
        city?: string;
        state?: string;
        pincode?: string;
        lat?: number;
        lng?: number;
        contactPhone?: string;
        bloodStock?: Record<string, number>;
    }): Promise<any>;
    deleteHospital(id: string): Promise<{
        success: boolean;
        id?: undefined;
    } | {
        success: boolean;
        id: string;
    }>;
    restockHospital(hospitalId: string, dto: {
        bloodGroup: string;
        units?: number;
        deltaUnits?: number;
        type?: string;
        notes?: string;
        createdBy?: string;
    }): Promise<{
        success: boolean;
        stock: Record<string, number>;
        currentStock: Record<string, number>;
        bloodGroup: string;
        currentUnits: number;
    }>;
    getStockHistory(hospitalId: string): Promise<any[]>;
    getStats(): Promise<any>;
    updateVerifiedRecipients(hospitalId: string, testEmail: string, testPhone: string): Promise<{
        success: boolean;
    }>;
}
