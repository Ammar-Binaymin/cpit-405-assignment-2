/**
 * Global University Directory
 * CPIT-405 Assignment 2
 * 
 * Features:
 * - University search using Hipolabs API
 * - Country filtering
 * - Performance optimized
 * - SEO-friendly implementation
 */

'use strict';

// ==========================================
// Configuration & Constants
// ==========================================

const CONFIG = {
    API_URL: 'http://universities.hipolabs.com/search',
    API_URL_BACKUP: 'https://raw.githubusercontent.com/Hipo/university-domains-list/master/world_universities_and_domains.json',
    USE_BACKUP: false, // Toggle to use backup API
    MIN_SEARCH_LENGTH: 2,
    DEBOUNCE_DELAY: 300,
    CACHE_DURATION: 300000, // 5 minutes
};

// ==========================================
// State Management
// ==========================================

const state = {
    totalSearches: 0,
    currentResults: [],
    allCountries: new Set(),
    searchCache: new Map(),
    lastSearchTerm: '',
};

// ==========================================
// DOM Elements Cache
// ==========================================

const elements = {
    // Form elements
    searchInput: document.getElementById('searchInput'),
    searchBtn: document.getElementById('searchBtn'),
    searchForm: document.querySelector('.search-form'),
    
    // Control elements
    countryFilter: document.getElementById('countryFilter'),
    clearBtn: document.getElementById('clearBtn'),
    retryBtn: document.getElementById('retryBtn'),
    
    // State containers
    loadingState: document.getElementById('loadingState'),
    errorState: document.getElementById('errorState'),
    emptyState: document.getElementById('emptyState'),
    noResultsState: document.getElementById('noResultsState'),
    resultsContainer: document.getElementById('resultsContainer'),
    
    // Results elements
    resultsList: document.getElementById('resultsList'),
    searchedTerm: document.getElementById('searchedTerm'),
    
    // Statistics
    totalSearches: document.getElementById('totalSearches'),
    resultsCount: document.getElementById('resultsCount'),
    errorMessage: document.getElementById('errorMessage'),
    
    // Quick search buttons
    quickButtons: document.querySelectorAll('.quick-btn'),
};

// ==========================================
// Utility Functions
// ==========================================

/**
 * Debounce function for performance optimization
 */
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

/**
 * Escape HTML to prevent XSS attacks
 */
function escapeHTML(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

/**
 * Format domain from URL
 */
function formatDomain(url) {
    try {
        const urlObj = new URL(url);
        return urlObj.hostname.replace('www.', '');
    } catch {
        return url;
    }
}

/**
 * Get country flag emoji
 */
function getCountryFlag(countryName) {
    const flagMap = {
        'Saudi Arabia': '🇸🇦', 'United States': '🇺🇸', 'United Kingdom': '🇬🇧',
        'Canada': '🇨🇦', 'Australia': '🇦🇺', 'Germany': '🇩🇪', 'France': '🇫🇷',
        'Japan': '🇯🇵', 'China': '🇨🇳', 'India': '🇮🇳', 'Brazil': '🇧🇷',
        'Mexico': '🇲🇽', 'Spain': '🇪🇸', 'Italy': '🇮🇹', 'Netherlands': '🇳🇱',
        'Switzerland': '🇨🇭', 'Sweden': '🇸🇪', 'Norway': '🇳🇴', 'Denmark': '🇩🇰',
        'Finland': '🇫🇮', 'South Korea': '🇰🇷', 'Singapore': '🇸🇬',
        'New Zealand': '🇳🇿', 'Russia': '🇷🇺', 'Turkey': '🇹🇷', 'Egypt': '🇪🇬',
        'South Africa': '🇿🇦', 'Argentina': '🇦🇷', 'Chile': '🇨🇱',
        'Poland': '🇵🇱', 'UAE': '🇦🇪', 'Pakistan': '🇵🇰', 'Ireland': '🇮🇪',
    };
    return flagMap[countryName] || '🌍';
}

/**
 * Show notification
 */
function showNotification(message, type = 'info') {
    // Remove existing notification
    const existing = document.querySelector('.notification');
    if (existing) existing.remove();
    
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;
    notification.setAttribute('role', 'alert');
    notification.setAttribute('aria-live', 'polite');
    
    Object.assign(notification.style, {
        position: 'fixed',
        top: '20px',
        right: '20px',
        padding: '1rem 1.5rem',
        borderRadius: '8px',
        backgroundColor: type === 'success' ? '#2E7D32' : type === 'error' ? '#D32F2F' : '#0288D1',
        color: '#fff',
        fontWeight: '500',
        boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
        zIndex: '10000',
        animation: 'slideIn 0.3s ease',
    });
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

// ==========================================
// State Management Functions
// ==========================================

/**
 * Show specific UI state
 */
function showState(stateName) {
    const states = ['loadingState', 'errorState', 'emptyState', 'noResultsState', 'resultsContainer'];
    
    states.forEach(state => {
        elements[state]?.classList.add('hidden');
    });
    
    if (elements[stateName]) {
        elements[stateName].classList.remove('hidden');
        
        // Update ARIA attributes
        if (stateName === 'loadingState') {
            elements[stateName].setAttribute('aria-busy', 'true');
        } else {
            elements.loadingState?.setAttribute('aria-busy', 'false');
        }
    }
}

/**
 * Update statistics display
 */
function updateStatistics(resultsCount = 0) {
    if (elements.totalSearches) {
        elements.totalSearches.textContent = state.totalSearches;
    }
    if (elements.resultsCount) {
        elements.resultsCount.textContent = resultsCount;
    }
}

/**
 * Show error message
 */
function showError(message) {
    if (elements.errorMessage) {
        elements.errorMessage.textContent = message || 'An unexpected error occurred. Please try again.';
    }
    showState('errorState');
}

// ==========================================
// API Functions
// ==========================================

/**
 * Search universities via API with caching and fallback
 */
async function searchUniversities(searchTerm) {
    try {
        showState('loadingState');
        
        // Check cache first
        const cacheKey = searchTerm.toLowerCase();
        const cached = state.searchCache.get(cacheKey);
        
        if (cached && Date.now() - cached.timestamp < CONFIG.CACHE_DURATION) {
            console.log('Using cached results for:', searchTerm);
            processResults(cached.data, searchTerm);
            return;
        }
        
        let universities = [];
        
        try {
            // Try primary API first (with both HTTP and HTTPS)
            const apiUrls = [
                `https://universities.hipolabs.com/search?name=${encodeURIComponent(searchTerm)}`,
                `http://universities.hipolabs.com/search?name=${encodeURIComponent(searchTerm)}`
            ];
            
            console.log('Trying primary API...');
            
            for (const apiUrl of apiUrls) {
                try {
                    const controller = new AbortController();
                    const timeoutId = setTimeout(() => controller.abort(), 5000);
                    
                    const response = await fetch(apiUrl, {
                        signal: controller.signal,
                        mode: 'cors',
                        headers: {
                            'Accept': 'application/json',
                        },
                    });
                    
                    clearTimeout(timeoutId);
                    
                    if (response.ok) {
                        universities = await response.json();
                        console.log('✓ Primary API succeeded');
                        break;
                    }
                } catch (e) {
                    console.log(`Failed with ${apiUrl.includes('https') ? 'HTTPS' : 'HTTP'}, trying next...`);
                    continue;
                }
            }
            
            // If primary API failed, try backup
            if (universities.length === 0 || !universities) {
                throw new Error('Primary API failed');
            }
            
        } catch (primaryError) {
            console.log('Primary API unavailable, using backup...');
            
            // Fallback to GitHub-hosted JSON
            const backupUrl = 'https://raw.githubusercontent.com/Hipo/university-domains-list/master/world_universities_and_domains.json';
            
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 10000);
            
            const response = await fetch(backupUrl, {
                signal: controller.signal,
                headers: {
                    'Accept': 'application/json',
                },
            });
            
            clearTimeout(timeoutId);
            
            if (!response.ok) {
                throw new Error('Both primary and backup APIs failed');
            }
            
            const allUniversities = await response.json();
            
            // Filter results locally
            const searchLower = searchTerm.toLowerCase();
            universities = allUniversities.filter(uni => 
                uni.name.toLowerCase().includes(searchLower) ||
                uni.country.toLowerCase().includes(searchLower)
            );
            
            console.log('✓ Using backup API with client-side filtering');
        }
        
        // Cache the results
        state.searchCache.set(cacheKey, {
            data: universities,
            timestamp: Date.now(),
        });
        
        // Process results
        processResults(universities, searchTerm);
        
    } catch (error) {
        console.error('Search error:', error);
        
        if (error.name === 'AbortError') {
            showError('Request timed out. Please check your connection and try again.');
        } else {
            showError('Unable to reach university database. Please try again later or check your internet connection.');
        }
    }
}

/**
 * Process search results
 */
function processResults(universities, searchTerm) {
    state.totalSearches++;
    state.currentResults = universities;
    state.lastSearchTerm = searchTerm;
    
    updateStatistics(universities.length);
    
    if (universities.length === 0) {
        if (elements.searchedTerm) {
            elements.searchedTerm.textContent = searchTerm;
        }
        showState('noResultsState');
        return;
    }
    
    // Extract countries
    extractCountries(universities);
    
    // Display results
    displayUniversities(universities);
    showState('resultsContainer');
    
    showNotification(`Found ${universities.length} universities`, 'success');
    
    console.log(`Found ${universities.length} universities`);
}

/**
 * Extract unique countries from results
 */
function extractCountries(universities) {
    state.allCountries.clear();
    
    universities.forEach(uni => {
        if (uni.country) {
            state.allCountries.add(uni.country);
        }
    });
    
    updateCountryFilter();
}

/**
 * Update country filter dropdown
 */
function updateCountryFilter() {
    if (!elements.countryFilter) return;
    
    // Clear existing options except first
    elements.countryFilter.innerHTML = '<option value="all">All Countries</option>';
    
    // Sort countries alphabetically
    const sortedCountries = Array.from(state.allCountries).sort();
    
    // Create document fragment for performance
    const fragment = document.createDocumentFragment();
    
    sortedCountries.forEach(country => {
        const option = document.createElement('option');
        option.value = country;
        option.textContent = `${getCountryFlag(country)} ${country}`;
        fragment.appendChild(option);
    });
    
    elements.countryFilter.appendChild(fragment);
}

// ==========================================
// Display Functions
// ==========================================

/**
 * Display universities in grid
 */
function displayUniversities(universities) {
    if (!elements.resultsList) return;
    
    // Clear previous results
    elements.resultsList.innerHTML = '';
    
    // Create document fragment for performance
    const fragment = document.createDocumentFragment();
    
    universities.forEach((uni, index) => {
        const card = createUniversityCard(uni, index);
        fragment.appendChild(card);
    });
    
    elements.resultsList.appendChild(fragment);
}

/**
 * Create university card element
 */
function createUniversityCard(university, index) {
    const card = document.createElement('article');
    card.className = 'university-card';
    card.setAttribute('role', 'listitem');
    card.style.animationDelay = `${Math.min(index * 50, 500)}ms`;
    
    const flag = getCountryFlag(university.country);
    const stateProvince = university['state-province'];
    
    // Build websites HTML
    let websitesHTML = '';
    if (university.web_pages?.length > 0) {
        websitesHTML = university.web_pages.map(url => 
            `<a href="${escapeHTML(url)}" 
                target="_blank" 
                rel="noopener noreferrer" 
                class="website-link"
                aria-label="Visit ${escapeHTML(formatDomain(url))}">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M8 1C4.13 1 1 4.13 1 8s3.13 7 7 7 7-3.13 7-7-3.13-7-7-7zm0 12c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z" fill="currentColor"/>
                    <path d="M8 3C6.34 3 5 4.34 5 6h2c0-.55.45-1 1-1s1 .45 1 1c0 1-1.5 1.5-1.5 3h2c0-1.5 1.5-2 1.5-3 0-1.66-1.34-3-3-3z" fill="currentColor"/>
                </svg>
                Visit ${escapeHTML(formatDomain(url))}
            </a>`
        ).join('');
    } else {
        websitesHTML = '<span class="detail-value" style="color: var(--gray-500);">No website available</span>';
    }
    
    // Build domains HTML
    let domainsHTML = '';
    if (university.domains?.length > 0) {
        domainsHTML = university.domains.map(domain => 
            `<span class="domain-tag">${escapeHTML(domain)}</span>`
        ).join('');
    } else {
        domainsHTML = '<span style="color: var(--gray-500);">N/A</span>';
    }
    
    card.innerHTML = `
        <div class="university-header">
            <div class="university-icon" aria-hidden="true">🎓</div>
            <div class="university-info">
                <h4 class="university-title">${escapeHTML(university.name)}</h4>
                <div class="university-country">
                    <span aria-hidden="true">${flag}</span>
                    <span>${escapeHTML(university.country)}</span>
                </div>
            </div>
        </div>
        
        <div class="university-details">
            ${stateProvince ? `
            <div class="detail-row">
                <span class="detail-icon" aria-hidden="true">📍</span>
                <div class="detail-content">
                    <div class="detail-label">State/Province</div>
                    <div class="detail-value">${escapeHTML(stateProvince)}</div>
                </div>
            </div>
            ` : ''}
            
            <div class="detail-row">
                <span class="detail-icon" aria-hidden="true">🌐</span>
                <div class="detail-content">
                    <div class="detail-label">Email Domains</div>
                    <div class="detail-value">${domainsHTML}</div>
                </div>
            </div>
            
            <div class="detail-row">
                <span class="detail-icon" aria-hidden="true">🔗</span>
                <div class="detail-content">
                    <div class="detail-label">Official Website${university.web_pages?.length > 1 ? 's' : ''}</div>
                    <div class="university-websites">${websitesHTML}</div>
                </div>
            </div>
        </div>
    `;
    
    return card;
}

// ==========================================
// Event Handlers
// ==========================================

/**
 * Handle search form submission
 */
function handleSearch(event) {
    if (event) event.preventDefault();
    
    const searchTerm = elements.searchInput?.value.trim();
    
    if (!searchTerm) {
        showNotification('Please enter a university name to search', 'error');
        elements.searchInput?.focus();
        return;
    }
    
    if (searchTerm.length < CONFIG.MIN_SEARCH_LENGTH) {
        showNotification(`Please enter at least ${CONFIG.MIN_SEARCH_LENGTH} characters`, 'error');
        elements.searchInput?.focus();
        return;
    }
    
    searchUniversities(searchTerm);
}

/**
 * Handle country filter change
 */
function handleCountryFilter() {
    const selectedCountry = elements.countryFilter?.value;
    
    if (selectedCountry === 'all') {
        displayUniversities(state.currentResults);
        updateStatistics(state.currentResults.length);
    } else {
        const filtered = state.currentResults.filter(uni => uni.country === selectedCountry);
        displayUniversities(filtered);
        updateStatistics(filtered.length);
    }
}

/**
 * Handle clear results
 */
function handleClear() {
    if (elements.searchInput) {
        elements.searchInput.value = '';
    }
    state.currentResults = [];
    state.allCountries.clear();
    showState('emptyState');
    elements.searchInput?.focus();
    showNotification('Results cleared', 'info');
}

/**
 * Handle quick search button click
 */
function handleQuickSearch(event) {
    const searchTerm = event.target.getAttribute('data-search');
    if (searchTerm && elements.searchInput) {
        elements.searchInput.value = searchTerm;
        handleSearch();
    }
}

// ==========================================
// Event Listeners Setup
// ==========================================

function setupEventListeners() {
    // Search form
    elements.searchForm?.addEventListener('submit', handleSearch);
    elements.searchBtn?.addEventListener('click', handleSearch);
    
    // Control buttons
    elements.clearBtn?.addEventListener('click', handleClear);
    elements.retryBtn?.addEventListener('click', handleSearch);
    
    // Country filter
    elements.countryFilter?.addEventListener('change', handleCountryFilter);
    
    // Quick search buttons
    elements.quickButtons?.forEach(btn => {
        btn.addEventListener('click', handleQuickSearch);
    });
    
    // Search input Enter key
    elements.searchInput?.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleSearch();
        }
    });
}

// ==========================================
// Initialization
// ==========================================

/**
 * Initialize the application
 */
function init() {
    console.log('🎓 Global University Directory - Initialized');
    console.log('API:', CONFIG.API_URL);
    console.log('Performance optimizations: Caching, Debouncing, Fragment rendering');
    
    // Setup event listeners
    setupEventListeners();
    
    // Show initial state
    showState('emptyState');
    
    // Focus search input
    elements.searchInput?.focus();
    
    // Log accessibility features
    console.log('✓ Semantic HTML, ARIA labels, Keyboard navigation enabled');
    console.log('✓ SEO optimized with meta tags and structured data');
}

// ==========================================
// Application Start
// ==========================================

// Initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}

// Export for debugging (optional)
if (typeof window !== 'undefined') {
    window.UniversityDirectory = {
        search: searchUniversities,
        clearResults: handleClear,
        getState: () => ({ ...state }),
        version: '1.0.0',
    };
}

// Log project information
console.log('%c🎓 CPIT-405 Assignment 2', 'color: #003366; font-size: 18px; font-weight: bold;');
console.log('%cGlobal University Directory', 'color: #8B1538; font-size: 14px; font-weight: bold;');
console.log('%cFeatures: Search, Filter, Cache, Performance Optimized', 'color: #495057; font-size: 12px;');

