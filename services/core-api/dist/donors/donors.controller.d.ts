import { DonorsService } from './donors.service';
export declare class UpdateLocationDto {
    lat: number;
    lng: number;
}
export declare class UpdateAvailabilityDto {
    status: 'ACTIVE' | 'INACTIVE';
}
export declare class AdminUpdateDonorDto {
    name?: string;
    phone?: string;
    bloodGroup?: string;
    status?: 'ACTIVE' | 'INACTIVE';
    lat?: number;
    lng?: number;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
    locationSource?: 'GPS' | 'MANUAL';
}
export declare class DonorsController {
    private donorsService;
    constructor(donorsService: DonorsService);
    findAll(): Promise<any[]>;
    getMe(req: any): Promise<any>;
    getHistory(req: any): Promise<any[]>;
    findOne(id: string): Promise<any>;
    updateLocation(req: any, dto: UpdateLocationDto): Promise<void>;
    updateAvailability(req: any, dto: UpdateAvailabilityDto): Promise<any>;
    adminUpdateDonor(id: string, dto: AdminUpdateDonorDto): Promise<any>;
    deleteDonor(id: string): Promise<{
        success: boolean;
        id: string;
    }>;
}
