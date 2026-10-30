import { HospitalsService } from './hospitals.service';
export declare class HospitalsController {
    private hospitalsService;
    constructor(hospitalsService: HospitalsService);
    findAll(): Promise<any[]>;
    searchStock(bloodGroup: string, unitsNeeded?: string, lat?: string, lng?: string, excludeHospitalId?: string): Promise<any[]>;
    getStats(): Promise<any>;
    getMe(req: any): Promise<any>;
    getDashboard(req: any): Promise<{
        hospital: any;
        activeRequests: any[];
        recentResponses: any[];
    }>;
    findOne(id: string): Promise<any>;
    getDashboardById(id: string): Promise<{
        hospital: any;
        activeRequests: any[];
        recentResponses: any[];
    }>;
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
    getStockHistory(id: string): Promise<any[]>;
    recordStockTransaction(id: string, dto: {
        bloodGroup: string;
        units?: number;
        deltaUnits?: number;
        type?: string;
        notes?: string;
    }, req: any): Promise<{
        success: boolean;
        stock: Record<string, number>;
        currentStock: Record<string, number>;
        bloodGroup: string;
        currentUnits: number;
    }>;
    updateStock(req: any, dto: Record<string, number>): Promise<{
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
    updateStockById(id: string, dto: Record<string, number>): Promise<{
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
    updateVerifiedRecipients(req: any, dto: {
        testEmail: string;
        testPhone: string;
    }): Promise<{
        success: boolean;
    }>;
}
