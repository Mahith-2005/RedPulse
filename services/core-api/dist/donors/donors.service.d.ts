import { Pool } from 'pg';
export declare class DonorsService {
    private db;
    constructor(db: Pool);
    findAll(): Promise<any[]>;
    findByUserId(userId: string): Promise<any>;
    findById(id: string): Promise<any>;
    updateLocation(userId: string, lat: number, lng: number): Promise<void>;
    updateAvailability(userId: string, status: 'ACTIVE' | 'INACTIVE'): Promise<any>;
    getDonationHistory(userId: string): Promise<any[]>;
    updateScore(donorId: string, score: number): Promise<void>;
    recordResponse(donorId: string, requestId: string, action: 'ACCEPTED' | 'REJECTED' | 'TIMEOUT', responseTimeSec: number, reason?: string): Promise<void>;
    getEligibleDonorsInRadius(lat: number, lng: number, radiusKm: number, bloodGroups: string[]): Promise<any[]>;
    updateDonor(id: string, dto: {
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
    }): Promise<any>;
    deleteDonor(id: string): Promise<{
        success: boolean;
        id: string;
    }>;
}
