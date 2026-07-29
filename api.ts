// api.ts - BMONI Sandbox API Bridge and Mock Data Engine

// Types & Interfaces
export interface Vault {
    id: string;
    name: string;
    saved: number;
    target: number;
    days: number;
}

export interface LedgerItem {
    id: string;
    name: string;
    category: string;
    amount: number;
    date: string;
}

export interface AccountSummary {
    balance: number;
    currency: string;
    vaults: Vault[];
}

export interface EvaluationResult {
    intercepted: boolean;
    tradeOffText: string;
    suggestedAmount: number;
}

export interface TransferResult {
    success: boolean;
    transactionId: string;
    newBalance: number;
}

export interface VaultResult {
    success: boolean;
    vault: Vault;
}

export interface OnboardingState {
    userId: string;
    walletAddress: string;
    kycVerified: boolean;
    railActive: boolean;
    generalStatus: string;
    currentStep: number;
}

// Configuration state
let USE_MOCK_MODE = true; // Toggleable via UI
const API_BASE_URL = 'http://localhost:5000/api';

// Local storage keys for persisting the Mock Sandbox State
const STORAGE_KEYS = {
    BALANCE: 'goalguard_balance',
    VAULTS: 'goalguard_vaults',
    LEDGER: 'goalguard_ledger',
    ONBOARDING: 'goalguard_onboarding'
};

// Initial state values for Mock Mode
const INITIAL_STATE = {
    balance: 150000,
    onboarding: {
        userId: '',
        walletAddress: '',
        kycVerified: false,
        railActive: false,
        generalStatus: 'Not Onboarded',
        currentStep: 0
    },
    vaults: [
        {
            id: 'v-1',
            name: 'Course Certification',
            saved: 65000,
            target: 100000,
            days: 22
        }
    ],
    ledger: [
        {
            id: 't-1',
            name: 'Netflix Subscription',
            category: 'Entertainment',
            amount: -4400,
            date: '2026-07-28'
        },
        {
            id: 't-2',
            name: 'Salary Inflow (Sandbox)',
            category: 'Salary',
            amount: 100000,
            date: '2026-07-25'
        },
        {
            id: 't-3',
            name: 'Gig Payout',
            category: 'Income',
            amount: 54400,
            date: '2026-07-24'
        }
    ]
};

// Initialize Mock Database in LocalStorage if empty
function initializeMockDb(): void {
    if (localStorage.getItem(STORAGE_KEYS.BALANCE) === null) {
        localStorage.setItem(STORAGE_KEYS.BALANCE, JSON.stringify(INITIAL_STATE.balance));
    }
    if (localStorage.getItem(STORAGE_KEYS.VAULTS) === null) {
        localStorage.setItem(STORAGE_KEYS.VAULTS, JSON.stringify(INITIAL_STATE.vaults));
    }
    if (localStorage.getItem(STORAGE_KEYS.LEDGER) === null) {
        localStorage.setItem(STORAGE_KEYS.LEDGER, JSON.stringify(INITIAL_STATE.ledger));
    }
    if (localStorage.getItem(STORAGE_KEYS.ONBOARDING) === null) {
        localStorage.setItem(STORAGE_KEYS.ONBOARDING, JSON.stringify(INITIAL_STATE.onboarding));
    }
}

// Call initializer
initializeMockDb();

// Helper to get mock data
function getMockData(key: string): any {
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : null;
}

// Helper to save mock data
function setMockData(key: string, value: any): void {
    localStorage.setItem(key, JSON.stringify(value));
}

/**
 * Switch the API client between Mock Mode and Live Mode
 * @param {boolean} useMock 
 */
export function setMockMode(useMock: boolean): void {
    USE_MOCK_MODE = useMock;
    console.log(`GoalGuard active network layer: ${USE_MOCK_MODE ? 'Mock Sandbox' : 'Live Backend API'}`);
}

/**
 * Get the current mock mode setting status
 */
export function getMockMode(): boolean {
    return USE_MOCK_MODE;
}

/**
 * Fetch Account Summary containing Liquid Balance & Active Vaults
 */
export async function fetchAccountSummary(): Promise<AccountSummary> {
    if (USE_MOCK_MODE) {
        // Return simulated sandbox payload
        const balance = getMockData(STORAGE_KEYS.BALANCE) as number;
        const vaults = getMockData(STORAGE_KEYS.VAULTS) as Vault[];
        
        // Simulating network latency (100ms)
        await new Promise(resolve => setTimeout(resolve, 100));
        return {
            balance: balance,
            currency: 'NGN',
            vaults: vaults
        };
    } else {
        // Real call to the .NET Minimal API backend
        const response = await fetch(`${API_BASE_URL}/account/summary`);
        if (!response.ok) throw new Error('Failed to retrieve live summary');
        return await response.json();
    }
}

/**
 * Send a transfer request to the backend or mock evaluator for AI trade-off computation
 */
export async function evaluateTransfer(amount: number, category: string): Promise<EvaluationResult> {
    if (USE_MOCK_MODE) {
        await new Promise(resolve => setTimeout(resolve, 600)); // Simulate AI analysis lag
        
        const vaults = getMockData(STORAGE_KEYS.VAULTS) as Vault[];
        const activeVault = vaults.find(v => v.saved < v.target);
        
        if (!activeVault) {
            // No active target goal, proceed without friction intercept
            return {
                intercepted: false,
                tradeOffText: '',
                suggestedAmount: amount
            };
        }
        
        // Calculate dynamic delay impact
        const remainingTarget = activeVault.target - activeVault.saved;
        const requiredDailySavingsRate = Math.round(remainingTarget / activeVault.days);
        
        // Delay calculation
        const delayDays = Math.max(1, Math.ceil(amount / (requiredDailySavingsRate || 1000)));
        const suggestedAmount = Math.round(amount * 0.48 / 100) * 100; // ~48% rounded to nearest hundred
        
        const tradeOffText = `Sending ₦${amount.toLocaleString()} for ${category} now will delay your '${activeVault.name}' target by ${delayDays} days. If you send ₦${suggestedAmount.toLocaleString()} instead, you stay on track for your target date!`;
        
        return {
            intercepted: true,
            tradeOffText: tradeOffText,
            suggestedAmount: suggestedAmount
        };
    } else {
        const response = await fetch(`${API_BASE_URL}/transfer/evaluate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount, category })
        });
        if (!response.ok) throw new Error('Evaluation request failed');
        return await response.json();
    }
}

/**
 * Execute the transfer after the user makes a decision (proceed, adjust, or cancel)
 */
export async function executeTransfer(
    recipientName: string, 
    bankName: string, 
    accountNum: string, 
    amount: number, 
    category: string
): Promise<TransferResult> {
    if (USE_MOCK_MODE) {
        await new Promise(resolve => setTimeout(resolve, 300));
        
        const balance = getMockData(STORAGE_KEYS.BALANCE) as number;
        if (balance < amount) {
            throw new Error('Insufficient funds in sandbox account');
        }
        
        // Deduct balance
        const newBalance = balance - amount;
        setMockData(STORAGE_KEYS.BALANCE, newBalance);
        
        // Add transaction ledger item
        const ledger = getMockData(STORAGE_KEYS.LEDGER) as LedgerItem[];
        const newTx: LedgerItem = {
            id: `t-${Date.now()}`,
            name: `${recipientName} (${bankName})`,
            category: category,
            amount: -amount,
            date: new Date().toISOString().split('T')[0]
        };
        ledger.unshift(newTx);
        setMockData(STORAGE_KEYS.LEDGER, ledger);
        
        return {
            success: true,
            transactionId: `TXN-${Math.floor(100000 + Math.random() * 900000)}`,
            newBalance: newBalance
        };
    } else {
        const response = await fetch(`${API_BASE_URL}/transfer/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ recipientName, bankName, accountNum, amount, category })
        });
        if (!response.ok) throw new Error('Transfer execution failed');
        return await response.json();
    }
}

/**
 * Create a new locked Goal Vault in BMONI
 */
export async function createVault(name: string, target: number, days: number): Promise<VaultResult> {
    if (USE_MOCK_MODE) {
        await new Promise(resolve => setTimeout(resolve, 200));
        
        const vaults = getMockData(STORAGE_KEYS.VAULTS) as Vault[];
        const newVault: Vault = {
            id: `v-${Date.now()}`,
            name: name,
            saved: 0,
            target: target,
            days: days
        };
        vaults.push(newVault);
        setMockData(STORAGE_KEYS.VAULTS, vaults);
        
        return {
            success: true,
            vault: newVault
        };
    } else {
        const response = await fetch(`${API_BASE_URL}/vault/create`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, target, days })
        });
        if (!response.ok) throw new Error('Failed to create vault in sandbox');
        return await response.json();
    }
}

/**
 * Fetch BMONI Onboarding Status (User, Wallet, KYC, Rails)
 */
export async function fetchOnboardingStatus(): Promise<OnboardingState> {
    if (USE_MOCK_MODE) {
        await new Promise(resolve => setTimeout(resolve, 100));
        return getMockData(STORAGE_KEYS.ONBOARDING) as OnboardingState;
    } else {
        const response = await fetch(`${API_BASE_URL}/onboarding/status`);
        if (!response.ok) throw new Error('Failed to retrieve onboarding status');
        return await response.json();
    }
}

/**
 * Execute a specific step in the BMONI Sandbox onboarding sequence
 */
export async function runOnboardingStep(stepNumber: number): Promise<OnboardingState> {
    if (USE_MOCK_MODE) {
        await new Promise(resolve => setTimeout(resolve, 800)); // Simulate BMONI network call
        
        const state = getMockData(STORAGE_KEYS.ONBOARDING) as OnboardingState;
        
        if (stepNumber === 1) {
            state.userId = 'usr_' + Math.random().toString(36).substring(2, 11);
            state.currentStep = 1;
            state.generalStatus = 'In Progress';
        } else if (stepNumber === 2) {
            state.walletAddress = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
            state.currentStep = 2;
        } else if (stepNumber === 3) {
            state.kycVerified = true;
            state.currentStep = 3;
        } else if (stepNumber === 4) {
            state.railActive = true;
            state.currentStep = 4;
            state.generalStatus = 'Onboarded';
            
            // Credit sandbox user with initial BMONI test funds
            const balance = getMockData(STORAGE_KEYS.BALANCE) as number;
            setMockData(STORAGE_KEYS.BALANCE, balance + 1000);
            
            const ledger = getMockData(STORAGE_KEYS.LEDGER) as LedgerItem[];
            ledger.unshift({
                id: `t-${Date.now()}`,
                name: 'BMONI CNGN Sandbox Credit',
                category: 'Salary',
                amount: 1000,
                date: new Date().toISOString().split('T')[0]
            });
            setMockData(STORAGE_KEYS.LEDGER, ledger);
        }
        
        setMockData(STORAGE_KEYS.ONBOARDING, state);
        return state;
    } else {
        const response = await fetch(`${API_BASE_URL}/onboarding/setup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ step: stepNumber })
        });
        if (!response.ok) throw new Error(`Onboarding step ${stepNumber} failed`);
        return await response.json();
    }
}
