// app.ts - GoalGuard UI Controller & State Orchestrator
import { 
    fetchAccountSummary, 
    evaluateTransfer, 
    executeTransfer, 
    createVault, 
    setMockMode, 
    getMockMode,
    fetchOnboardingStatus,
    runOnboardingStep,
    Vault,
    LedgerItem,
    AccountSummary,
    EvaluationResult,
    OnboardingState
} from './api';

document.addEventListener('DOMContentLoaded', () => {
    // State cache
    let currentAccountSummary: AccountSummary | null = null;
    
    interface PendingTransfer {
        recipientName: string;
        bankName: string;
        accountNum: string;
        amount: number;
        category: string;
        suggestedAmount: number;
    }
    let pendingTransfer: PendingTransfer | null = null; // Stores details of intercepted transfer

    // DOM Selections
    const balanceAmountEl = document.getElementById('balanceAmount') as HTMLElement;
    const vaultsListEl = document.getElementById('vaultsList') as HTMLElement;
    const vaultCountEl = document.getElementById('vaultCount') as HTMLElement;
    const ledgerListEl = document.getElementById('ledgerList') as HTMLElement;
    
    // Toggle Mode
    const modeToggle = document.getElementById('modeToggle') as HTMLInputElement;
    const statusBadge = document.getElementById('statusBadge') as HTMLElement;
    const statusText = document.getElementById('statusText') as HTMLElement;
    const modeLabel = document.getElementById('modeLabel') as HTMLElement;

    // Wallet display on Balance Card
    const accNumberEl = document.getElementById('accNumber') as HTMLElement;

    // BMONI Onboarding Panel Elements
    const bmoniGeneralStatusEl = document.getElementById('bmoniGeneralStatus') as HTMLElement;
    const bmoniStatus1El = document.getElementById('bmoniStatus1') as HTMLElement;
    const bmoniStatus2El = document.getElementById('bmoniStatus2') as HTMLElement;
    const bmoniStatus3El = document.getElementById('bmoniStatus3') as HTMLElement;
    const bmoniStatus4El = document.getElementById('bmoniStatus4') as HTMLElement;
    
    const bmoniUserDetailEl = document.getElementById('bmoniUserDetail') as HTMLElement;
    const bmoniWalletDetailEl = document.getElementById('bmoniWalletDetail') as HTMLElement;
    
    const bmoniStep1El = document.getElementById('bmoniStep1') as HTMLElement;
    const bmoniStep2El = document.getElementById('bmoniStep2') as HTMLElement;
    const bmoniStep3El = document.getElementById('bmoniStep3') as HTMLElement;
    const bmoniStep4El = document.getElementById('bmoniStep4') as HTMLElement;
    
    const runOnboardingBtn = document.getElementById('runOnboardingBtn') as HTMLButtonElement;
    const onboardingSpinner = document.getElementById('onboardingSpinner') as HTMLElement;

    // Transfer Form
    const transferForm = document.getElementById('transferForm') as HTMLFormElement;
    const transferAmountInput = document.getElementById('transferAmount') as HTMLInputElement;
    const recipientNameInput = document.getElementById('recipientName') as HTMLInputElement;
    const bankNameInput = document.getElementById('bankName') as HTMLSelectElement;
    const accountNumInput = document.getElementById('accountNum') as HTMLInputElement;
    const transferCategoryInput = document.getElementById('transferCategory') as HTMLSelectElement;
    const sendSpinner = document.getElementById('sendSpinner') as HTMLElement;
    const sendBtn = document.getElementById('sendBtn') as HTMLButtonElement;

    // Vault Creation Form
    const toggleNewVaultBtn = document.getElementById('toggleNewVaultBtn') as HTMLButtonElement;
    const newVaultForm = document.getElementById('newVaultForm') as HTMLFormElement;
    const vaultNameInput = document.getElementById('vaultNameInput') as HTMLInputElement;
    const vaultTargetInput = document.getElementById('vaultTargetInput') as HTMLInputElement;
    const vaultDaysInput = document.getElementById('vaultDaysInput') as HTMLInputElement;
    const cancelVaultBtn = document.getElementById('cancelVaultBtn') as HTMLButtonElement;

    // Intercept Modal
    const interceptModal = document.getElementById('interceptModal') as HTMLElement;
    const insightText = document.getElementById('insightText') as HTMLElement;
    const adjustBtn = document.getElementById('adjustBtn') as HTMLButtonElement;
    const proceedBtn = document.getElementById('proceedBtn') as HTMLButtonElement;
    const cancelBtn = document.getElementById('cancelBtn') as HTMLButtonElement;

    // Toast
    const toast = document.getElementById('toast') as HTMLElement;
    const toastMessage = document.getElementById('toastMessage') as HTMLElement;

    // ==========================================
    // Initialization
    // ==========================================
    async function init(): Promise<void> {
        setupEventListeners();
        syncToggleState();
        await refreshDashboard();
    }

    // ==========================================
    // Event Binding
    // ==========================================
    function setupEventListeners(): void {
        // Toggle Mock / Live API Mode
        modeToggle.addEventListener('change', async (e: Event) => {
            const target = e.target as HTMLInputElement;
            const isMock = target.checked;
            setMockMode(isMock);
            syncToggleState();
            showToast(isMock ? "Switched to BMONI Sandbox Mock Mode" : "Switched to Live API Mode");
            await refreshDashboard();
        });

        // Run Sandbox Onboarding Auto-Setup Step-by-Step
        runOnboardingBtn.addEventListener('click', async () => {
            setOnboardingLoading(true);
            try {
                // Step 1: Create User
                showToast("Step 1: Creating BMONI sandbox user profile...");
                let state = await runOnboardingStep(1);
                renderOnboarding(state);
                
                // Step 2: Create Wallet
                showToast("Step 2: Requesting challenge and generating smart wallet...");
                state = await runOnboardingStep(2);
                renderOnboarding(state);
                
                // Step 3: Complete KYC
                showToast("Step 3: Verifying sandbox KYC details...");
                state = await runOnboardingStep(3);
                renderOnboarding(state);
                
                // Step 4: Activate NGN Rail
                showToast("Step 4: Activating NGN rail & crediting test CNGN...");
                state = await runOnboardingStep(4);
                renderOnboarding(state);
                
                showToast("BMONI Sandbox onboarding fully active! Test funds ready.");
                await refreshDashboard();
            } catch (err: any) {
                showToast(`Onboarding wizard failed: ${err.message}`, true);
            } finally {
                setOnboardingLoading(false);
            }
        });

        // Toggle New Vault Accordion
        toggleNewVaultBtn.addEventListener('click', () => {
            newVaultForm.classList.remove('hidden');
            toggleNewVaultBtn.classList.add('hidden');
        });

        cancelVaultBtn.addEventListener('click', () => {
            resetVaultForm();
        });

        // Submit New Goal Vault
        newVaultForm.addEventListener('submit', async (e: Event) => {
            e.preventDefault();
            const name = vaultNameInput.value.trim();
            const target = Number(vaultTargetInput.value);
            const days = Number(vaultDaysInput.value);

            try {
                const res = await createVault(name, target, days);
                if (res.success) {
                    showToast(`Goal Vault "${name}" created successfully!`);
                    resetVaultForm();
                    await refreshDashboard();
                }
            } catch (err: any) {
                showToast(`Vault creation failed: ${err.message}`, true);
            }
        });

        // Submit Transfer (Interception flow)
        transferForm.addEventListener('submit', async (e: Event) => {
            e.preventDefault();
            
            const amount = Number(transferAmountInput.value);
            const category = transferCategoryInput.value;
            const recipientName = recipientNameInput.value.trim();
            const bankName = bankNameInput.value;
            const accountNum = accountNumInput.value;

            if (amount <= 0) return;

            // Insufficient check
            if (currentAccountSummary && currentAccountSummary.balance < amount) {
                showToast("Insufficient balance in BMONI account!", true);
                return;
            }

            setLoadingState(true);
            
            try {
                // Call API layer evaluation
                const evalResult = await evaluateTransfer(amount, category);
                
                setLoadingState(false);

                if (evalResult.intercepted) {
                    // Cache transfer intent
                    pendingTransfer = {
                        recipientName,
                        bankName,
                        accountNum,
                        amount,
                        category,
                        suggestedAmount: evalResult.suggestedAmount
                    };
                    
                    // Show AI Intercept modal
                    openInterceptModal(evalResult);
                } else {
                    // Straight payout execute if no savings goal exists
                    await executeFinalTransfer(recipientName, bankName, accountNum, amount, category);
                }
            } catch (err: any) {
                setLoadingState(false);
                showToast(`Evaluation Error: ${err.message}`, true);
            }
        });

        // Intercept Modal Action: Adjust amount
        adjustBtn.addEventListener('click', async () => {
            if (!pendingTransfer) return;
            const pt = pendingTransfer;
            hideInterceptModal();
            setLoadingState(true);
            
            try {
                await executeFinalTransfer(pt.recipientName, pt.bankName, pt.accountNum, pt.suggestedAmount, pt.category);
                showToast(`Nudge applied! Sent adjusted amount of ₦${pt.suggestedAmount.toLocaleString()}`);
            } catch (err: any) {
                showToast(`Transfer failed: ${err.message}`, true);
            } finally {
                setLoadingState(false);
                pendingTransfer = null;
            }
        });

        // Intercept Modal Action: Proceed anyway
        proceedBtn.addEventListener('click', async () => {
            if (!pendingTransfer) return;
            const pt = pendingTransfer;
            hideInterceptModal();
            setLoadingState(true);
            
            try {
                await executeFinalTransfer(pt.recipientName, pt.bankName, pt.accountNum, pt.amount, pt.category);
                showToast(`Transfer of ₦${pt.amount.toLocaleString()} completed successfully.`);
            } catch (err: any) {
                showToast(`Transfer failed: ${err.message}`, true);
            } finally {
                setLoadingState(false);
                pendingTransfer = null;
            }
        });

        // Intercept Modal Action: Cancel
        cancelBtn.addEventListener('click', () => {
            if (pendingTransfer) {
                showToast(`Wise choice! ₦${pendingTransfer.amount.toLocaleString()} guarded in your vaults.`);
            }
            hideInterceptModal();
            pendingTransfer = null;
        });
    }

    // ==========================================
    // UI Helpers
    // ==========================================
    function syncToggleState(): void {
        const isMock = modeToggle.checked;
        if (isMock) {
            statusBadge.className = 'status-badge live';
            statusText.innerText = 'Mock Sandbox';
            modeLabel.innerText = 'Demo Sandbox Active';
        } else {
            statusBadge.className = 'status-badge connected';
            statusText.innerText = 'Live API';
            modeLabel.innerText = 'Live BMONI Endpoint';
        }
    }

    function resetVaultForm(): void {
        newVaultForm.reset();
        newVaultForm.classList.add('hidden');
        toggleNewVaultBtn.classList.remove('hidden');
    }

    function setLoadingState(isLoading: boolean): void {
        if (isLoading) {
            sendSpinner.classList.remove('hidden');
            sendBtn.disabled = true;
            const labelSpan = sendBtn.querySelector('span:not(.btn-spinner)') as HTMLElement;
            if (labelSpan) labelSpan.style.opacity = '0.5';
        } else {
            sendSpinner.classList.add('hidden');
            sendBtn.disabled = false;
            const labelSpan = sendBtn.querySelector('span:not(.btn-spinner)') as HTMLElement;
            if (labelSpan) labelSpan.style.opacity = '1';
        }
    }

    function openInterceptModal(evalResult: EvaluationResult): void {
        insightText.innerText = evalResult.tradeOffText;
        adjustBtn.innerText = `Send ₦${evalResult.suggestedAmount.toLocaleString()} Instead`;
        interceptModal.classList.remove('hidden');
    }

    function hideInterceptModal(): void {
        interceptModal.classList.add('hidden');
    }

    function setOnboardingLoading(isLoading: boolean): void {
        if (isLoading) {
            onboardingSpinner.classList.remove('hidden');
            runOnboardingBtn.disabled = true;
            const labelSpan = runOnboardingBtn.querySelector('span:not(.btn-spinner)') as HTMLElement;
            if (labelSpan) labelSpan.style.opacity = '0.5';
        } else {
            onboardingSpinner.classList.add('hidden');
            runOnboardingBtn.disabled = false;
            const labelSpan = runOnboardingBtn.querySelector('span:not(.btn-spinner)') as HTMLElement;
            if (labelSpan) labelSpan.style.opacity = '1';
        }
    }

    function renderOnboarding(state: OnboardingState): void {
        if (!state) return;
        
        bmoniGeneralStatusEl.innerText = state.generalStatus;
        
        if (state.generalStatus === 'Onboarded') {
            bmoniGeneralStatusEl.style.color = 'var(--color-success)';
            bmoniGeneralStatusEl.style.background = 'var(--color-success-bg)';
            bmoniGeneralStatusEl.style.padding = '2px 8px';
            bmoniGeneralStatusEl.style.borderRadius = '12px';
            
            const btnSpan = runOnboardingBtn.querySelector('span:not(.btn-spinner)') as HTMLElement;
            if (btnSpan) btnSpan.innerText = 'Sandbox Active';
            runOnboardingBtn.disabled = true;
            runOnboardingBtn.classList.add('btn-secondary-outline');
            runOnboardingBtn.classList.remove('btn-secondary');
        } else if (state.generalStatus === 'In Progress') {
            bmoniGeneralStatusEl.style.color = 'var(--color-warning)';
            bmoniGeneralStatusEl.style.background = 'var(--color-warning-bg)';
            bmoniGeneralStatusEl.style.padding = '2px 8px';
            bmoniGeneralStatusEl.style.borderRadius = '12px';
        } else {
            bmoniGeneralStatusEl.style.color = 'var(--text-muted)';
            bmoniGeneralStatusEl.style.background = 'rgba(255,255,255,0.05)';
            bmoniGeneralStatusEl.style.padding = '2px 8px';
            bmoniGeneralStatusEl.style.borderRadius = '12px';
        }
        
        // Step 1 Create User
        if (state.currentStep >= 1) {
            bmoniStep1El.classList.add('step-completed');
            bmoniStatus1El.innerText = 'Onboarded';
            bmoniStatus1El.style.color = 'var(--color-success)';
            bmoniUserDetailEl.innerText = `UserId: ${state.userId}`;
        } else {
            bmoniStep1El.classList.remove('step-completed');
            bmoniStatus1El.innerText = 'Pending';
            bmoniStatus1El.style.color = 'var(--text-secondary)';
            bmoniUserDetailEl.innerText = 'POST /v1/users';
        }
        
        // Step 2 Create Smart Wallet
        if (state.currentStep >= 2) {
            bmoniStep2El.classList.add('step-completed');
            bmoniStatus2El.innerText = 'Created';
            bmoniStatus2El.style.color = 'var(--color-success)';
            bmoniWalletDetailEl.innerText = `CNGN: ${state.walletAddress.substring(0, 10)}...`;
            accNumberEl.innerText = `Wallet: ${state.walletAddress.substring(0, 10)}...`;
        } else {
            bmoniStep2El.classList.remove('step-completed');
            bmoniStatus2El.innerText = 'Pending';
            bmoniStatus2El.style.color = 'var(--text-secondary)';
            bmoniWalletDetailEl.innerText = 'POST /v1/.../owner-proof-challenges';
            accNumberEl.innerText = 'Wallet: Not Created';
        }
        
        // Step 3 Sandbox KYC
        if (state.currentStep >= 3) {
            bmoniStep3El.classList.add('step-completed');
            bmoniStatus3El.innerText = 'Verified';
            bmoniStatus3El.style.color = 'var(--color-success)';
        } else {
            bmoniStep3El.classList.remove('step-completed');
            bmoniStatus3El.innerText = 'Pending';
            bmoniStatus3El.style.color = 'var(--text-secondary)';
        }
        
        // Step 4 Activate NGN Rail
        if (state.currentStep >= 4) {
            bmoniStep4El.classList.add('step-completed');
            bmoniStatus4El.innerText = 'Active & Funded';
            bmoniStatus4El.style.color = 'var(--color-success)';
        } else {
            bmoniStep4El.classList.remove('step-completed');
            bmoniStatus4El.innerText = 'Pending';
            bmoniStatus4El.style.color = 'var(--text-secondary)';
        }
    }

    // Toast Notifications
    function showToast(message: string, isError = false): void {
        toastMessage.innerText = message;
        toast.style.borderColor = isError ? 'var(--color-error)' : 'var(--brand-blue)';
        toast.classList.remove('hidden');
        setTimeout(() => toast.classList.add('show'), 50);

        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.classList.add('hidden'), 350);
        }, 3000);
    }

    // ==========================================
    // Data Loading & Syncing
    // ==========================================
    async function refreshDashboard(): Promise<void> {
        try {
            const data = await fetchAccountSummary();
            currentAccountSummary = data;
            
            // Render Balance
            balanceAmountEl.innerText = data.balance.toLocaleString();
            
            // Render Vaults
            renderVaults(data.vaults);
            
            // Render Ledger (Mock Mode feeds from LocalStorage)
            if (getMockMode()) {
                const ledgerData = localStorage.getItem('goalguard_ledger');
                renderLedger(ledgerData ? JSON.parse(ledgerData) : []);
            } else {
                try {
                    const response = await fetch('http://localhost:5000/api/account/ledger');
                    if (response.ok) {
                        const logs = await response.json();
                        renderLedger(logs);
                    }
                } catch (e) {
                    console.log("Could not load live ledger, showing synthetic sandbox records.");
                    const ledgerData = localStorage.getItem('goalguard_ledger');
                    renderLedger(ledgerData ? JSON.parse(ledgerData) : []);
                }
            }
            
            // Fetch and render onboarding status
            try {
                const onboarding = await fetchOnboardingStatus();
                renderOnboarding(onboarding);
            } catch (err) {
                console.log("Could not load onboarding status.");
            }
        } catch (err: any) {
            showToast(`Dashboard Error: ${err.message}`, true);
        }
    }

    function renderVaults(vaults: Vault[]): void {
        vaultsListEl.innerHTML = '';
        vaultCountEl.innerText = `${vaults.length} ${vaults.length === 1 ? 'Vault' : 'Vaults'}`;

        if (vaults.length === 0) {
            vaultsListEl.innerHTML = `
                <div class="empty-state">
                    <p style="color: var(--text-secondary); text-align: center; padding: 20px 0; font-size: 13px;">
                        No active Goal Vaults.<br>Create a vault above to begin guarding your money.
                    </p>
                </div>
            `;
            return;
        }

        vaults.forEach(vault => {
            const pct = Math.min(100, Math.round((vault.saved / vault.target) * 100));
            const vaultEl = document.createElement('div');
            vaultEl.className = 'vault-item';
            vaultEl.innerHTML = `
                <div class="vault-info">
                    <div class="vault-header">
                        <span class="vault-name">${escapeHtml(vault.name)}</span>
                        <span class="vault-percentage">${pct}%</span>
                    </div>
                    <div class="progress-bar-container">
                        <div class="progress-bar-fill" style="width: ${pct}%;"></div>
                    </div>
                    <div class="vault-footer">
                        <span class="vault-saved">₦${vault.saved.toLocaleString()} saved</span>
                        <span class="vault-target">of ₦${vault.target.toLocaleString()}</span>
                    </div>
                    <div class="vault-deadline">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                        Target date: in ${vault.days} days
                    </div>
                </div>
            `;
            vaultsListEl.appendChild(vaultEl);
        });
    }

    function renderLedger(ledgerItems: LedgerItem[]): void {
        ledgerListEl.innerHTML = '';
        if (!ledgerItems || ledgerItems.length === 0) {
            ledgerListEl.innerHTML = '<p style="color: var(--text-muted); text-align: center; padding: 12px; font-size: 13px;">No transactions recorded.</p>';
            return;
        }

        ledgerItems.forEach(item => {
            const isDebit = item.amount < 0;
            const amountFormatted = `${isDebit ? '-' : '+'} ₦${Math.abs(item.amount).toLocaleString()}`;
            
            const ledgerEl = document.createElement('div');
            ledgerEl.className = 'ledger-item';
            ledgerEl.innerHTML = `
                <div class="ledger-icon ${isDebit ? 'debit' : 'credit'}">
                    ${isDebit 
                        ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>`
                        : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>`
                    }
                </div>
                <div class="ledger-details">
                    <span class="ledger-name">${escapeHtml(item.name)}</span>
                    <span class="ledger-category">${escapeHtml(item.category)}</span>
                </div>
                <div class="ledger-amount ${isDebit ? 'debit' : 'credit'}">${amountFormatted}</div>
            `;
            ledgerListEl.appendChild(ledgerEl);
        });
    }

    // Direct transaction execution
    async function executeFinalTransfer(
        recipientName: string, 
        bankName: string, 
        accountNum: string, 
        amount: number, 
        category: string
    ): Promise<void> {
        const res = await executeTransfer(recipientName, bankName, accountNum, amount, category);
        if (res.success) {
            transferForm.reset();
            await refreshDashboard();
        }
    }

    // HTML Escape helper to prevent security vulnerabilities
    function escapeHtml(str: string): string {
        return str.replace(/&/g, "&amp;")
                  .replace(/</g, "&lt;")
                  .replace(/>/g, "&gt;")
                  .replace(/"/g, "&quot;")
                  .replace(/'/g, "&#039;");
    }

    // Boot app
    init();
});
