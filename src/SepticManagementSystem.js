import React, { useState, useEffect, useCallback } from 'react';
import { MapPin, Calendar, Clock, Plus, Bell, Trash2, Edit3, AlertTriangle, Mail, Settings, Search, X, Upload, Download, Save, Database, CheckCircle, AlertCircle, RefreshCw, HardDrive } from 'lucide-react';

// Import Leaflet components
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';

// Fix for default markers in Leaflet
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

// ============================================
// DATA PERSISTENCE LAYER
// ============================================

const STORAGE_KEYS = {
  JOBS: 'septic_mgmt_jobs',
  EMAIL_SETTINGS: 'septic_mgmt_email_settings',
  EMAIL_HISTORY: 'septic_mgmt_email_history',
  APP_VERSION: 'septic_mgmt_version',
  LAST_SYNC: 'septic_mgmt_last_sync',
  BACKUP_PREFIX: 'septic_mgmt_backup_'
};

const CURRENT_VERSION = '61.0';

class DataPersistence {
  constructor() {
    this.isAvailable = this.checkStorageAvailable();
  }

  checkStorageAvailable() {
    try {
      const test = '__storage_test__';
      localStorage.setItem(test, test);
      localStorage.removeItem(test);
      return true;
    } catch (e) {
      console.warn('LocalStorage not available:', e);
      return false;
    }
  }

  // Save data with error handling and compression
  save(key, data) {
    if (!this.isAvailable) return false;
    
    let serialized;
    try {
      serialized = JSON.stringify({
        data: data,
        timestamp: new Date().toISOString(),
        version: CURRENT_VERSION
      });
      
      // Check size before saving (localStorage typically has 5-10MB limit)
      const sizeInBytes = new Blob([serialized]).size;
      const sizeInMB = sizeInBytes / 1024 / 1024;
      
      if (sizeInMB > 4) {
        console.warn(`Data size (${sizeInMB.toFixed(2)}MB) approaching localStorage limit`);
        // Implement cleanup of old data if needed
        this.cleanupOldBackups();
      }
      
      localStorage.setItem(key, serialized);
      return true;
    } catch (e) {
      console.error('Failed to save data:', e);
      if (e.name === 'QuotaExceededError') {
        // Try to free up space
        this.cleanupOldBackups();
        try {
          localStorage.setItem(key, serialized);
          return true;
        } catch (retryError) {
          console.error('Still failed after cleanup:', retryError);
          return false;
        }
      }
      return false;
    }
  }

  // Load data with version migration
  load(key, defaultValue = null) {
    if (!this.isAvailable) return defaultValue;
    
    try {
      const item = localStorage.getItem(key);
      if (!item) return defaultValue;
      
      const parsed = JSON.parse(item);
      
      // Handle version migration if needed
      if (parsed.version && parsed.version !== CURRENT_VERSION) {
        const migrated = this.migrateData(parsed.data, parsed.version, key);
        return migrated;
      }
      
      return parsed.data || defaultValue;
    } catch (e) {
      console.error('Failed to load data:', e);
      return defaultValue;
    }
  }

  // Version migration handler
  migrateData(data, fromVersion, key) {
    console.log(`Migrating ${key} from version ${fromVersion} to ${CURRENT_VERSION}`);
    return data;
  }

  // Create backup
  createBackup() {
    const backupData = {
      jobs: this.load(STORAGE_KEYS.JOBS, []),
      emailSettings: this.load(STORAGE_KEYS.EMAIL_SETTINGS, {}),
      emailHistory: this.load(STORAGE_KEYS.EMAIL_HISTORY, []),
      timestamp: new Date().toISOString(),
      version: CURRENT_VERSION
    };
    
    const backupKey = `${STORAGE_KEYS.BACKUP_PREFIX}${Date.now()}`;
    this.save(backupKey, backupData);
    
    return backupData;
  }

  // Restore from backup
  restoreBackup(backupData) {
    try {
      if (backupData.jobs) this.save(STORAGE_KEYS.JOBS, backupData.jobs);
      if (backupData.emailSettings) this.save(STORAGE_KEYS.EMAIL_SETTINGS, backupData.emailSettings);
      if (backupData.emailHistory) this.save(STORAGE_KEYS.EMAIL_HISTORY, backupData.emailHistory);
      
      this.save(STORAGE_KEYS.LAST_SYNC, new Date().toISOString());
      return true;
    } catch (e) {
      console.error('Failed to restore backup:', e);
      return false;
    }
  }

  // Export all data as JSON file
  exportData() {
    const exportData = {
      jobs: this.load(STORAGE_KEYS.JOBS, []),
      emailSettings: this.load(STORAGE_KEYS.EMAIL_SETTINGS, {}),
      emailHistory: this.load(STORAGE_KEYS.EMAIL_HISTORY, []),
      exportDate: new Date().toISOString(),
      version: CURRENT_VERSION,
      appName: 'Septic Tank Management System'
    };
    
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `septic_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    window.URL.revokeObjectURL(url);
    
    return exportData;
  }

  // Import data from JSON file
  async importData(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      
      reader.onload = (e) => {
        try {
          const importedData = JSON.parse(e.target.result);
          
          // Validate imported data structure
          if (!importedData.jobs || !Array.isArray(importedData.jobs)) {
            throw new Error('Invalid data format: missing or invalid jobs array');
          }
          
          // Create backup before importing
          this.createBackup();
          
          // Import the data
          const success = this.restoreBackup(importedData);
          
          if (success) {
            resolve(importedData);
          } else {
            reject(new Error('Failed to import data'));
          }
        } catch (error) {
          reject(error);
        }
      };
      
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsText(file);
    });
  }

  // Clean up old backups (keep last 5)
  cleanupOldBackups() {
    const backups = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(STORAGE_KEYS.BACKUP_PREFIX)) {
        backups.push(key);
      }
    }
    
    // Sort by timestamp (newer first)
    backups.sort((a, b) => {
      const timeA = parseInt(a.replace(STORAGE_KEYS.BACKUP_PREFIX, ''));
      const timeB = parseInt(b.replace(STORAGE_KEYS.BACKUP_PREFIX, ''));
      return timeB - timeA;
    });
    
    // Keep only the 5 most recent backups
    const toDelete = backups.slice(5);
    toDelete.forEach(key => localStorage.removeItem(key));
    
    return toDelete.length;
  }

  // Get storage usage info
  getStorageInfo() {
    if (!this.isAvailable) {
      return { used: 0, percentage: 0, available: true };
    }
    
    let totalSize = 0;
    for (let key in localStorage) {
      if (localStorage.hasOwnProperty(key)) {
        totalSize += localStorage[key].length + key.length;
      }
    }
    
    // Approximate - localStorage typically has 5-10MB limit
    const limitMB = 5;
    const usedMB = totalSize / 1024 / 1024;
    const percentage = (usedMB / limitMB) * 100;
    
    return {
      used: usedMB,
      limit: limitMB,
      percentage: Math.min(percentage, 100),
      available: percentage < 90
    };
  }

  // Clear all app data
  clearAllData() {
    const keys = Object.values(STORAGE_KEYS);
    keys.forEach(key => {
      if (typeof key === 'string' && !key.includes('PREFIX')) {
        localStorage.removeItem(key);
      }
    });
    
    // Clear backups
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(STORAGE_KEYS.BACKUP_PREFIX)) {
        localStorage.removeItem(key);
      }
    }
  }
}

// Create singleton instance
const persistence = new DataPersistence();

// Custom colored markers for urgency
const createColoredIcon = (color) => {
  return L.divIcon({
    className: 'custom-div-icon',
    html: `<div style="background-color: ${color}; width: 20px; height: 20px; border-radius: 50%; border: 2px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3);"></div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10]
  });
};

// CSS to fix Leaflet z-index issues
const mapStyles = `
  .leaflet-container {
    z-index: 1 !important;
  }
  .leaflet-pane,
  .leaflet-tile-pane,
  .leaflet-overlay-pane,
  .leaflet-shadow-pane,
  .leaflet-marker-pane,
  .leaflet-tooltip-pane,
  .leaflet-popup-pane,
  .leaflet-map-pane {
    z-index: 1 !important;
  }
  .leaflet-top, 
  .leaflet-bottom,
  .leaflet-control {
    z-index: 2 !important;
  }
  .leaflet-popup {
    z-index: 3 !important;
  }
  .custom-div-icon {
    background: none !important;
    border: none !important;
  }
  .map-container,
  .map-container *,
  .map-container .leaflet-container,
  .map-container .leaflet-container * {
    z-index: 1 !important;
  }
  body.modal-open .map-container {
    pointer-events: none;
  }
  body.modal-open .leaflet-container {
    z-index: -1 !important;
  }
`;

const SepticManagementSystem = () => {
  // ============================================
  // HELPER FUNCTIONS
  // ============================================
  
  // Validate coordinates helper
  const isValidCoordinate = (lat, lng) => {
    return lat !== null && lng !== null &&
           lat !== undefined && lng !== undefined &&
           !isNaN(lat) && !isNaN(lng) &&
           isFinite(lat) && isFinite(lng) &&
           Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  };
  
  // Default coordinates for Springfield, IL
  const getDefaultCoordinates = () => ({
    lat: 39.7817 + (Math.random() - 0.5) * 0.01,
    lng: -89.6501 + (Math.random() - 0.5) * 0.01
  });
  
  // ============================================
  // STATE INITIALIZATION WITH PERSISTENCE
  // ============================================
  
  const [isLoading, setIsLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState('saved'); // 'saved', 'saving', 'error'
  const [lastSaved, setLastSaved] = useState(null);
  const [storageInfo, setStorageInfo] = useState({ used: 0, percentage: 0 });
  
  // Initialize states with persisted data
  const [jobs, setJobsState] = useState([]);
  const [emailSettings, setEmailSettingsState] = useState({
    enabled: true,
    reminderDays: [90, 30, 7],
    fromEmail: 'your-business@septicservice.com',
    companyName: 'ABC Septic Services',
    businessNotifications: {
      enabled: true,
      businessEmail: 'notifications@septicservice.com',
      notifyDays: [14, 7, 1],
      includeOverdue: true,
      weeklyDigest: true,
      digestDay: 'monday',
      digestTime: '08:00'
    }
  });
  const [emailHistory, setEmailHistoryState] = useState([]);
  
  // Wrap setters with persistence
  const setJobs = useCallback((newJobs) => {
    const jobsToSet = typeof newJobs === 'function' ? newJobs(jobs) : newJobs;
    setJobsState(jobsToSet);
    setSaveStatus('saving');
    
    setTimeout(() => {
      const saved = persistence.save(STORAGE_KEYS.JOBS, jobsToSet);
      setSaveStatus(saved ? 'saved' : 'error');
      if (saved) {
        setLastSaved(new Date());
        updateStorageInfo();
      }
    }, 100);
  }, [jobs]);

  const setEmailSettings = useCallback((newSettings) => {
    const settingsToSet = typeof newSettings === 'function' ? newSettings(emailSettings) : newSettings;
    setEmailSettingsState(settingsToSet);
    setSaveStatus('saving');
    
    setTimeout(() => {
      const saved = persistence.save(STORAGE_KEYS.EMAIL_SETTINGS, settingsToSet);
      setSaveStatus(saved ? 'saved' : 'error');
      if (saved) setLastSaved(new Date());
    }, 100);
  }, [emailSettings]);

  const setEmailHistory = useCallback((newHistory) => {
    const historyToSet = typeof newHistory === 'function' ? newHistory(emailHistory) : newHistory;
    setEmailHistoryState(historyToSet);
    setSaveStatus('saving');
    
    setTimeout(() => {
      const saved = persistence.save(STORAGE_KEYS.EMAIL_HISTORY, historyToSet);
      setSaveStatus(saved ? 'saved' : 'error');
      if (saved) setLastSaved(new Date());
    }, 100);
  }, [emailHistory]);

  // Update storage info
  const updateStorageInfo = () => {
    const info = persistence.getStorageInfo();
    setStorageInfo(info);
  };

  // Load persisted data on mount
  useEffect(() => {
    const loadPersistedData = () => {
      try {
        const persistedJobs = persistence.load(STORAGE_KEYS.JOBS, []);
        const persistedEmailSettings = persistence.load(STORAGE_KEYS.EMAIL_SETTINGS, emailSettings);
        const persistedEmailHistory = persistence.load(STORAGE_KEYS.EMAIL_HISTORY, []);
        const lastSync = persistence.load(STORAGE_KEYS.LAST_SYNC, null);
        
        // Clean and validate job coordinates
        const validatedJobs = persistedJobs.map(job => {
          const lat = parseFloat(job.lat);
          const lng = parseFloat(job.lng);
          
          // If coordinates are invalid, use default Springfield, IL coordinates
          if (!isValidCoordinate(lat, lng)) {
            const defaultCoords = getDefaultCoordinates();
            return {
              ...job,
              lat: defaultCoords.lat,
              lng: defaultCoords.lng
            };
          }
          
          return {
            ...job,
            lat: lat,
            lng: lng
          };
        });
        
        if (validatedJobs.length > 0) setJobsState(validatedJobs);
        if (persistedEmailSettings) setEmailSettingsState(persistedEmailSettings);
        if (persistedEmailHistory.length > 0) setEmailHistoryState(persistedEmailHistory);
        if (lastSync) setLastSaved(new Date(lastSync));
        
        updateStorageInfo();
        setIsLoading(false);
      } catch (error) {
        console.error('Failed to load persisted data:', error);
        setIsLoading(false);
      }
    };
    
    loadPersistedData();
  }, []);

  // Auto-save indicator
  useEffect(() => {
    if (saveStatus === 'saved' || saveStatus === 'error') {
      const timer = setTimeout(() => {
        if (saveStatus === 'saved') setSaveStatus('saved');
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [saveStatus]);

  // ============================================
  // EXISTING APP STATE AND LOGIC
  // ============================================
  
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingJob, setEditingJob] = useState(null);
  const [selectedJob, setSelectedJob] = useState(null);
  const [showEmailSettings, setShowEmailSettings] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [addressSuggestions, setAddressSuggestions] = useState([]);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importData, setImportData] = useState(null);
  const [importStatus, setImportStatus] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [showClientList, setShowClientList] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [clientToDelete, setClientToDelete] = useState(null);
  const [showDataManager, setShowDataManager] = useState(false);

  // Search functionality
  const filteredJobs = jobs.filter(job => {
    const searchLower = searchTerm.toLowerCase();
    return job.customerName.toLowerCase().includes(searchLower) ||
           job.address.toLowerCase().includes(searchLower) ||
           job.phone.includes(searchTerm) ||
           job.email.toLowerCase().includes(searchLower) ||
           job.notes.toLowerCase().includes(searchLower);
  });

  // Get search suggestions (top 5 matches)
  const searchSuggestions = searchTerm.length >= 1 ? filteredJobs.slice(0, 5) : [];

  const selectSearchResult = (job) => {
    setSearchTerm(job.customerName);
    setSelectedJob(job);
    setShowSearchDropdown(false);
  };

  const clearSearch = () => {
    setSearchTerm('');
    setShowSearchDropdown(false);
    setSelectedJob(null);
  };

  // Calculate service info
  const calculateServiceInfo = (lastServiceDate, serviceInterval) => {
    const lastDate = new Date(lastServiceDate);
    const nextDate = new Date(lastDate);
    nextDate.setMonth(nextDate.getMonth() + serviceInterval);
    
    const today = new Date();
    const daysUntilService = Math.ceil((nextDate - today) / (1000 * 60 * 60 * 24));
    
    let urgency = 'normal';
    if (daysUntilService < 0) urgency = 'overdue';
    else if (daysUntilService <= 30) urgency = 'urgent';
    else if (daysUntilService <= 90) urgency = 'upcoming';
    
    return { nextDate, daysUntilService, urgency };
  };

  const getUrgencyColor = (urgency) => {
    switch (urgency) {
      case 'overdue': return 'bg-red-500';
      case 'urgent': return 'bg-orange-500';
      case 'upcoming': return 'bg-yellow-500';
      default: return 'bg-green-500';
    }
  };

  const getUrgencyText = (daysUntilService) => {
    if (daysUntilService < 0) return `${Math.abs(daysUntilService)} days overdue`;
    if (daysUntilService === 0) return 'Due today';
    return `${daysUntilService} days until service`;
  };

  // Email reminder functions
  const sendEmailReminder = (job, daysUntil) => {
    console.log('Sending email reminder:', {
      to: job.email,
      customer: job.customerName,
      daysUntil: daysUntil,
      nextServiceDate: calculateServiceInfo(job.lastServiceDate, job.serviceInterval).nextDate.toLocaleDateString()
    });
    
    alert(`Email reminder sent to ${job.customerName} (${job.email}) - ${daysUntil} days until service`);
  };

  const sendBusinessNotification = (job, daysUntil) => {
    const { urgency } = calculateServiceInfo(job.lastServiceDate, job.serviceInterval);
    const urgencyText = urgency === 'overdue' ? 'OVERDUE' : urgency.toUpperCase();
    
    console.log('Sending business notification:', {
      to: emailSettings.businessNotifications.businessEmail,
      subject: `Service Due: ${job.customerName} - ${urgencyText}`,
      customer: job.customerName,
      address: job.address,
      phone: job.phone,
      daysUntil: daysUntil,
      nextServiceDate: calculateServiceInfo(job.lastServiceDate, job.serviceInterval).nextDate.toLocaleDateString(),
      urgency: urgency
    });
    
    alert(`Business notification sent: ${job.customerName} service due in ${daysUntil} days (${urgencyText})`);
  };

  const sendWeeklyDigest = () => {
    const today = new Date();
    const overdueJobs = jobs.filter(job => {
      const { urgency } = calculateServiceInfo(job.lastServiceDate, job.serviceInterval);
      return urgency === 'overdue';
    });

    const urgentJobs = jobs.filter(job => {
      const { daysUntilService } = calculateServiceInfo(job.lastServiceDate, job.serviceInterval);
      return daysUntilService > 0 && daysUntilService <= 7;
    });

    const upcomingJobs = jobs.filter(job => {
      const { daysUntilService } = calculateServiceInfo(job.lastServiceDate, job.serviceInterval);
      return daysUntilService > 7 && daysUntilService <= 28;
    });

    const summaryText = `Weekly digest sent: ${overdueJobs.length} overdue, ${urgentJobs.length} urgent (≤7 days), ${upcomingJobs.length} upcoming (8-28 days)`;
    alert(summaryText);
  };

  const checkAndSendReminders = () => {
    if (!emailSettings.enabled) return;

    const today = new Date();
    const newEmailsSent = [];

    jobs.forEach(job => {
      const { nextDate, daysUntilService } = calculateServiceInfo(job.lastServiceDate, job.serviceInterval);

      // Customer reminders
      emailSettings.reminderDays.forEach(reminderDay => {
        if (daysUntilService === reminderDay) {
          const alreadySent = emailHistory.some(email => 
            email.jobId === job.id && 
            email.reminderDay === reminderDay &&
            email.dateSent === today.toDateString() &&
            email.type === 'customer'
          );

          if (!alreadySent) {
            sendEmailReminder(job, reminderDay);
            newEmailsSent.push({
              id: Date.now() + Math.random(),
              jobId: job.id,
              customerName: job.customerName,
              email: job.email,
              reminderDay: reminderDay,
              dateSent: today.toDateString(),
              status: 'sent',
              type: 'customer'
            });
          }
        }
      });
    });

    if (newEmailsSent.length > 0) {
      setEmailHistory(prev => [...prev, ...newEmailsSent]);
    }
  };

  useEffect(() => {
    if (!isLoading) {
      checkAndSendReminders();
    }
  }, [jobs, emailSettings, isLoading]);

  // CSV Import functionality
  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (!file || file.type !== 'text/csv') {
      setImportStatus('Please select a valid CSV file');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const csv = e.target.result;
        const lines = csv.split('\n');
        const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
        
        const requiredHeaders = ['customer_name', 'address', 'phone'];
        const missingHeaders = requiredHeaders.filter(h => !headers.includes(h));
        
        if (missingHeaders.length > 0) {
          setImportStatus(`Missing required columns: ${missingHeaders.join(', ')}`);
          return;
        }

        const customers = [];
        for (let i = 1; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          
          const values = line.split(',').map(v => v.trim().replace(/"/g, ''));
          const customer = {};
          
          headers.forEach((header, index) => {
            customer[header] = values[index] || '';
          });

          const lat = parseFloat(customer.lat || customer.latitude);
          const lng = parseFloat(customer.lng || customer.longitude);
          const defaultCoords = getDefaultCoordinates();
          
          const jobData = {
            id: Date.now() + Math.random(),
            customerName: customer.customer_name || customer.name || '',
            address: customer.address || '',
            lat: isValidCoordinate(lat, lng) ? lat : defaultCoords.lat,
            lng: isValidCoordinate(lat, lng) ? lng : defaultCoords.lng,
            phone: customer.phone || '',
            email: customer.email || '',
            tankSize: customer.tank_size || customer.tanksize || '1000 gallons',
            lastServiceDate: customer.last_service_date || customer.lastservice || '2024-01-01',
            serviceInterval: parseInt(customer.service_interval || customer.interval) || 24,
            notes: customer.notes || ''
          };

          customers.push(jobData);
        }

        setImportData(customers);
        setImportStatus(`Ready to import ${customers.length} customers`);
      } catch (error) {
        setImportStatus('Error reading CSV file. Please check the format.');
      }
    };
    
    reader.readAsText(file);
  };

  const confirmImport = () => {
    if (!importData) return;
    
    setIsImporting(true);
    setTimeout(() => {
      setJobs(prevJobs => [...prevJobs, ...importData]);
      setImportStatus(`Successfully imported ${importData.length} customers!`);
      setImportData(null);
      setIsImporting(false);
      
      setTimeout(() => {
        setShowImportModal(false);
        setImportStatus('');
      }, 2000);
    }, 1500);
  };

  const downloadTemplate = () => {
    const template = `customer_name,address,lat,lng,phone,email,tank_size,last_service_date,service_interval,notes
John Doe,"123 Main St, Springfield",39.7817,-89.6501,"(555) 123-4567",john@email.com,"1000 gallons",2024-01-15,24,"Access through back gate"
Jane Smith,"456 Oak Ave, Springfield",39.7850,-89.6480,"(555) 987-6543",jane@email.com,"1500 gallons",2024-03-20,36,"Preferred morning appointments"`;
    
    const blob = new Blob([template], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'customer_import_template.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const handleSaveJob = (jobData) => {
    if (editingJob) {
      setJobs(jobs.map(job => job.id === editingJob.id ? jobData : job));
      setEditingJob(null);
    } else {
      setJobs([...jobs, jobData]);
      setShowAddForm(false);
    }
  };

  const handleDeleteJob = (id) => {
    setJobs(jobs.filter(job => job.id !== id));
    setSelectedJob(null);
  };

  const urgentJobs = jobs.filter(job => {
    const { urgency } = calculateServiceInfo(job.lastServiceDate, job.serviceInterval);
    return urgency === 'overdue' || urgency === 'urgent';
  });

  // Check if any modal is open
  const isAnyModalOpen = showClientList || showEmailSettings || showAddForm || editingJob || showImportModal || showDeleteConfirm || showDataManager;

  // ============================================
  // ALL MODAL COMPONENTS WITH FIXED POSITIONING
  // ============================================
  
  const DataManagerModal = () => {
    const [importFile, setImportFile] = useState(null);
    const [importError, setImportError] = useState('');
    const [importSuccess, setImportSuccess] = useState('');
    const [showClearConfirm, setShowClearConfirm] = useState(false);

    const handleExportData = () => {
      persistence.exportData();
      setImportSuccess('Data exported successfully!');
      setTimeout(() => setImportSuccess(''), 3000);
    };

    const handleImportData = async () => {
      if (!importFile) {
        setImportError('Please select a file to import');
        return;
      }

      try {
        const importedData = await persistence.importData(importFile);
        
        // Reload the data into state
        setJobsState(importedData.jobs || []);
        setEmailSettingsState(importedData.emailSettings || emailSettings);
        setEmailHistoryState(importedData.emailHistory || []);
        
        setImportSuccess(`Successfully imported ${importedData.jobs?.length || 0} customers`);
        setImportError('');
        setImportFile(null);
        
        // Update storage info
        updateStorageInfo();
        
        setTimeout(() => {
          setImportSuccess('');
          setShowDataManager(false);
        }, 3000);
      } catch (error) {
        setImportError(`Import failed: ${error.message}`);
        setImportSuccess('');
      }
    };

    const handleClearAllData = () => {
      persistence.clearAllData();
      setJobsState([]);
      setEmailHistoryState([]);
      setEmailSettingsState({
        enabled: true,
        reminderDays: [90, 30, 7],
        fromEmail: 'your-business@septicservice.com',
        companyName: 'ABC Septic Services',
        businessNotifications: {
          enabled: true,
          businessEmail: 'notifications@septicservice.com',
          notifyDays: [14, 7, 1],
          includeOverdue: true,
          weeklyDigest: true,
          digestDay: 'monday',
          digestTime: '08:00'
        }
      });
      updateStorageInfo();
      setShowClearConfirm(false);
      setShowDataManager(false);
    };

    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 z-[99999] flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col">
          {/* Header */}
          <div className="p-4 border-b border-gray-200 bg-white rounded-t-lg shrink-0">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-semibold flex items-center gap-2">
                <Database className="h-5 w-5" />
                Data Management
              </h3>
              <button
                onClick={() => setShowDataManager(false)}
                className="text-gray-400 hover:text-gray-600 p-1 hover:bg-gray-100 rounded"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="flex-1 min-h-0 overflow-y-auto p-6">
            <div className="space-y-6">
              {/* Storage Info */}
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <h4 className="font-medium text-blue-900 mb-3 flex items-center gap-2">
                  <HardDrive className="h-4 w-4" />
                  Storage Status
                </h4>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span>Used Storage:</span>
                    <span className="font-medium">{storageInfo.used.toFixed(2)} MB / {storageInfo.limit || 5} MB</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div 
                      className={`h-2 rounded-full transition-all ${
                        storageInfo.percentage > 90 ? 'bg-red-600' :
                        storageInfo.percentage > 70 ? 'bg-yellow-500' :
                        'bg-green-500'
                      }`}
                      style={{ width: `${storageInfo.percentage}%` }}
                    />
                  </div>
                  <p className="text-xs text-gray-600">
                    {storageInfo.percentage > 90 && '⚠️ Storage nearly full - consider exporting data'}
                    {storageInfo.percentage <= 90 && storageInfo.percentage > 70 && 'Storage usage moderate'}
                    {storageInfo.percentage <= 70 && 'Plenty of storage available'}
                  </p>
                </div>
              </div>

              {/* Export Section */}
              <div className="border border-gray-200 rounded-lg p-4">
                <h4 className="font-medium text-gray-800 mb-3">Export Data</h4>
                <p className="text-sm text-gray-600 mb-3">
                  Download a complete backup of all your data including customers, settings, and email history.
                </p>
                <button
                  onClick={handleExportData}
                  className="bg-green-600 text-white px-4 py-2 rounded-md hover:bg-green-700 flex items-center gap-2"
                >
                  <Download className="h-4 w-4" />
                  Export All Data
                </button>
              </div>

              {/* Import Section */}
              <div className="border border-gray-200 rounded-lg p-4">
                <h4 className="font-medium text-gray-800 mb-3">Import Data</h4>
                <p className="text-sm text-gray-600 mb-3">
                  Restore data from a previously exported backup file. This will replace all current data.
                </p>
                <div className="space-y-3">
                  <input
                    type="file"
                    accept=".json"
                    onChange={(e) => setImportFile(e.target.files[0])}
                    className="w-full p-2 border border-gray-300 rounded-md"
                  />
                  {importFile && (
                    <div className="text-sm text-gray-600">
                      Selected: {importFile.name}
                    </div>
                  )}
                  <button
                    onClick={handleImportData}
                    disabled={!importFile}
                    className={`px-4 py-2 rounded-md flex items-center gap-2 ${
                      importFile 
                        ? 'bg-blue-600 text-white hover:bg-blue-700' 
                        : 'bg-gray-300 text-gray-500 cursor-not-allowed'
                    }`}
                  >
                    <Upload className="h-4 w-4" />
                    Import Data
                  </button>
                </div>
              </div>

              {/* Messages */}
              {importError && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md flex items-center gap-2">
                  <AlertCircle className="h-4 w-4" />
                  {importError}
                </div>
              )}
              
              {importSuccess && (
                <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-md flex items-center gap-2">
                  <CheckCircle className="h-4 w-4" />
                  {importSuccess}
                </div>
              )}

              {/* Clear Data Section */}
              <div className="border border-red-200 rounded-lg p-4 bg-red-50">
                <h4 className="font-medium text-red-800 mb-3">Danger Zone</h4>
                <p className="text-sm text-red-700 mb-3">
                  Clear all application data. This action cannot be undone!
                </p>
                {!showClearConfirm ? (
                  <button
                    onClick={() => setShowClearConfirm(true)}
                    className="bg-red-600 text-white px-4 py-2 rounded-md hover:bg-red-700 flex items-center gap-2"
                  >
                    <Trash2 className="h-4 w-4" />
                    Clear All Data
                  </button>
                ) : (
                  <div className="space-y-3">
                    <div className="bg-white border border-red-300 rounded p-3">
                      <p className="text-sm font-medium text-red-800">
                        Are you absolutely sure? This will delete:
                      </p>
                      <ul className="list-disc list-inside text-sm text-red-700 mt-2">
                        <li>All {jobs.length} customers</li>
                        <li>All email settings and history</li>
                        <li>All backups</li>
                      </ul>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={handleClearAllData}
                        className="bg-red-700 text-white px-4 py-2 rounded-md hover:bg-red-800"
                      >
                        Yes, Delete Everything
                      </button>
                      <button
                        onClick={() => setShowClearConfirm(false)}
                        className="bg-gray-300 text-gray-700 px-4 py-2 rounded-md hover:bg-gray-400"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-gray-200 bg-gray-50 rounded-b-lg shrink-0">
            <div className="flex justify-between items-center text-sm text-gray-600">
              <span>Data is automatically saved locally in your browser</span>
              {lastSaved && (
                <span>Last saved: {lastSaved.toLocaleTimeString()}</span>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const JobForm = ({ job, onSave, onCancel }) => {
    const [formData, setFormData] = useState({
      customerName: job?.customerName || '',
      address: job?.address || '',
      lat: job?.lat || '39.7817',
      lng: job?.lng || '-89.6501',
      lastServiceDate: job?.lastServiceDate || '',
      serviceInterval: job?.serviceInterval || 24,
      phone: job?.phone || '',
      email: job?.email || '',
      tankSize: job?.tankSize || '',
      notes: job?.notes || ''
    });

    const handleSubmit = () => {
      // Validate coordinates before saving
      const lat = parseFloat(formData.lat);
      const lng = parseFloat(formData.lng);
      
      if (!isValidCoordinate(lat, lng)) {
        alert('Please enter valid latitude and longitude values.\n\nLatitude must be between -90 and 90.\nLongitude must be between -180 and 180.');
        return;
      }
      
      onSave({
        ...formData,
        id: job?.id || Date.now(),
        lat: lat,
        lng: lng,
        serviceInterval: parseInt(formData.serviceInterval)
      });
    };

    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 z-[99997] flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
          <div className="p-4 border-b border-gray-200 bg-white rounded-t-lg shrink-0">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-semibold">
                {job ? 'Edit Job' : 'Add New Job'}
              </h3>
              <button onClick={onCancel} className="text-gray-400 hover:text-gray-600 p-1 hover:bg-gray-100 rounded">
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-6">
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Customer Name</label>
                <input
                  type="text"
                  value={formData.customerName}
                  onChange={(e) => setFormData({...formData, customerName: e.target.value})}
                  className="w-full p-2 border rounded-md"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Address</label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={(e) => setFormData({...formData, address: e.target.value})}
                  className="w-full p-2 border rounded-md"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Latitude</label>
                  <input
                    type="number"
                    step="any"
                    value={formData.lat}
                    onChange={(e) => setFormData({...formData, lat: e.target.value})}
                    className="w-full p-2 border rounded-md"
                    placeholder="e.g., 39.7817"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Longitude</label>
                  <input
                    type="number"
                    step="any"
                    value={formData.lng}
                    onChange={(e) => setFormData({...formData, lng: e.target.value})}
                    className="w-full p-2 border rounded-md"
                    placeholder="e.g., -89.6501"
                    required
                  />
                </div>
              </div>
              <p className="text-xs text-gray-500 -mt-2">
                Tip: Use Google Maps to find coordinates - right-click on a location and select "What's here?"
              </p>

              <div>
                <label className="block text-sm font-medium mb-1">Phone</label>
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData({...formData, phone: e.target.value})}
                  className="w-full p-2 border rounded-md"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Email</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({...formData, email: e.target.value})}
                  className="w-full p-2 border rounded-md"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Tank Size</label>
                <input
                  type="text"
                  value={formData.tankSize}
                  onChange={(e) => setFormData({...formData, tankSize: e.target.value})}
                  className="w-full p-2 border rounded-md"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Last Service Date</label>
                <input
                  type="date"
                  value={formData.lastServiceDate}
                  onChange={(e) => setFormData({...formData, lastServiceDate: e.target.value})}
                  className="w-full p-2 border rounded-md"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Service Interval (months)</label>
                <select
                  value={formData.serviceInterval}
                  onChange={(e) => setFormData({...formData, serviceInterval: e.target.value})}
                  className="w-full p-2 border rounded-md"
                >
                  <option value={12}>12 months</option>
                  <option value={18}>18 months</option>
                  <option value={24}>24 months</option>
                  <option value={36}>36 months</option>
                  <option value={48}>48 months</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Notes</label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => setFormData({...formData, notes: e.target.value})}
                  className="w-full p-2 border rounded-md h-20"
                />
              </div>
            </div>
          </div>

          <div className="p-4 border-t border-gray-200 bg-gray-50 rounded-b-lg shrink-0">
            <div className="flex gap-2">
              <button
                onClick={handleSubmit}
                className="flex-1 bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700"
              >
                Save
              </button>
              <button
                onClick={onCancel}
                className="flex-1 bg-gray-300 text-gray-700 px-4 py-2 rounded-md hover:bg-gray-400"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Loading screen
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading your data...</p>
        </div>
      </div>
    );
  }

  // ============================================
  // MAIN RENDER
  // ============================================
  
  return (
    <div className="max-w-7xl mx-auto p-4">
      <style dangerouslySetInnerHTML={{ __html: mapStyles }} />
      
      {/* Auto-save indicator */}
      <div className="fixed top-4 right-4 z-50">
        <div className={`px-3 py-1 rounded-full text-sm flex items-center gap-2 transition-all ${
          saveStatus === 'saving' ? 'bg-yellow-100 text-yellow-800' :
          saveStatus === 'error' ? 'bg-red-100 text-red-800' :
          'bg-green-100 text-green-800'
        }`}>
          {saveStatus === 'saving' && (
            <>
              <RefreshCw className="h-3 w-3 animate-spin" />
              Saving...
            </>
          )}
          {saveStatus === 'saved' && (
            <>
              <CheckCircle className="h-3 w-3" />
              Saved
            </>
          )}
          {saveStatus === 'error' && (
            <>
              <AlertCircle className="h-3 w-3" />
              Save failed
            </>
          )}
        </div>
      </div>

      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-800">Septic Tank Management</h1>
          <p className="text-gray-600">Track and schedule septic tank cleanings • v{CURRENT_VERSION}</p>
        </div>
        
        <div className="flex gap-4">
          {urgentJobs.length > 0 && (
            <div className="bg-red-100 border border-red-300 px-4 py-2 rounded-lg flex items-center gap-2">
              <Bell className="h-4 w-4 text-red-600" />
              <span className="text-red-700 font-medium">
                {urgentJobs.length} urgent job{urgentJobs.length !== 1 ? 's' : ''}
              </span>
            </div>
          )}
          
          <button
            onClick={() => setShowClientList(true)}
            className="bg-green-600 text-white px-4 py-2 rounded-lg flex items-center gap-2 hover:bg-green-700"
          >
            <Search className="h-4 w-4" />
            View All Clients
          </button>
          
          <button
            onClick={() => setShowAddForm(true)}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg flex items-center gap-2 hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Add Job
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="mb-6">
        <div className="relative max-w-md">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Search className="h-5 w-5 text-gray-400" />
          </div>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setShowSearchDropdown(e.target.value.length >= 1);
            }}
            className="block w-full pl-10 pr-10 py-2 border border-gray-300 rounded-md"
            placeholder="Search customers..."
          />
          {searchTerm && (
            <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
              <button onClick={clearSearch} className="text-gray-400 hover:text-gray-600">
                <X className="h-5 w-5" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Map View */}
        <div className="lg:col-span-2">
          <div className="bg-white rounded-lg shadow-md p-4">
            <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
              <MapPin className="h-5 w-5" />
              Job Locations ({filteredJobs.filter(job => isValidCoordinate(job.lat, job.lng)).length} of {filteredJobs.length})
            </h2>
            
            <div className="bg-blue-50 rounded-lg h-96 relative border-2 border-blue-200 overflow-hidden">
              {!isAnyModalOpen && filteredJobs.length > 0 ? (
                <MapContainer
                  center={[39.7817, -89.6501]}
                  zoom={13}
                  style={{ height: '100%', width: '100%' }}
                  zoomControl={true}
                >
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  
                  {filteredJobs
                    .filter(job => isValidCoordinate(job.lat, job.lng))
                    .map(job => {
                      const { urgency } = calculateServiceInfo(job.lastServiceDate, job.serviceInterval);
                      let iconColor = selectedJob && selectedJob.id === job.id ? '#8b5cf6' :
                                     urgency === 'overdue' ? '#ef4444' :
                                     urgency === 'urgent' ? '#f97316' :
                                     urgency === 'upcoming' ? '#eab308' : '#22c55e';
                      
                      return (
                        <Marker
                          key={job.id}
                          position={[parseFloat(job.lat), parseFloat(job.lng)]}
                          icon={createColoredIcon(iconColor)}
                          eventHandlers={{
                            click: () => setSelectedJob(job)
                          }}
                        >
                          <Popup>
                            <div className="text-sm">
                              <h4 className="font-semibold">{job.customerName}</h4>
                              <p>{job.address}</p>
                              <p className="text-blue-600">{job.phone}</p>
                            </div>
                          </Popup>
                        </Marker>
                      );
                    })}
                </MapContainer>
              ) : (
                <div className="h-full w-full flex items-center justify-center flex-col gap-4 text-center">
                  <MapPin className="h-12 w-12 text-blue-500" />
                  <div>
                    <h4 className="font-medium text-gray-700 mb-1">
                      {filteredJobs.length === 0 ? 'No Customers Yet' : 'Map Temporarily Hidden'}
                    </h4>
                    <p className="text-sm text-gray-500">
                      {filteredJobs.length === 0 ? 'Add your first customer to see them on the map' : 'Close any open dialogs to view the map'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Job Details Panel */}
        <div className="space-y-6">
          {selectedJob ? (
            <div className="bg-white rounded-lg shadow-md p-4">
              <div className="flex justify-between items-center mb-3">
                <h3 className="text-lg font-semibold">Job Details</h3>
                <button onClick={() => setSelectedJob(null)} className="text-gray-400 hover:text-gray-600">
                  <X className="h-5 w-5" />
                </button>
              </div>
              
              <div className="space-y-3">
                <div>
                  <h4 className="font-medium text-gray-700">{selectedJob.customerName}</h4>
                  <p className="text-sm text-gray-600">{selectedJob.address}</p>
                </div>
                
                <div className="flex gap-2 pt-3">
                  <button
                    onClick={() => setEditingJob(selectedJob)}
                    className="flex-1 bg-blue-600 text-white px-3 py-2 rounded-md text-sm hover:bg-blue-700"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => {
                      setClientToDelete(selectedJob);
                      setShowDeleteConfirm(true);
                    }}
                    className="flex-1 bg-red-600 text-white px-3 py-2 rounded-md text-sm hover:bg-red-700"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-lg shadow-md p-4">
              <h3 className="text-lg font-semibold mb-3">Job Details</h3>
              <div className="text-center py-8 text-gray-500">
                <MapPin className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                <p>No job selected</p>
              </div>
            </div>
          )}

          {/* Urgent Jobs List */}
          <div className="bg-white rounded-lg shadow-md p-4">
            <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-orange-500" />
              Urgent Jobs
            </h3>
            
            {urgentJobs.length === 0 ? (
              <p className="text-gray-500 text-sm">No urgent jobs at this time.</p>
            ) : (
              <div className="space-y-2">
                {urgentJobs.slice(0, 5).map(job => {
                  const { daysUntilService, urgency } = calculateServiceInfo(job.lastServiceDate, job.serviceInterval);
                  return (
                    <div
                      key={job.id}
                      className="border-l-4 border-red-500 pl-3 py-2 bg-red-50 cursor-pointer hover:bg-red-100"
                      onClick={() => setSelectedJob(job)}
                    >
                      <div className="font-medium text-sm">{job.customerName}</div>
                      <div className="text-xs text-gray-600">{job.address}</div>
                      <div className={`text-xs font-medium ${urgency === 'overdue' ? 'text-red-600' : 'text-orange-600'}`}>
                        {getUrgencyText(daysUntilService)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Advanced Settings Section */}
      <div className="mt-12 pt-8 border-t border-gray-200">
        <div className="bg-gray-50 rounded-lg p-6">
          <h2 className="text-xl font-semibold text-gray-800 mb-4">System Settings</h2>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <button
              onClick={() => setShowDataManager(true)}
              className="bg-indigo-600 text-white px-6 py-3 rounded-lg flex items-center gap-2 hover:bg-indigo-700"
            >
              <Database className="h-5 w-5" />
              Data Management
            </button>
            
            <button
              onClick={() => setShowImportModal(true)}
              className="bg-purple-600 text-white px-6 py-3 rounded-lg flex items-center gap-2 hover:bg-purple-700"
            >
              <Upload className="h-5 w-5" />
              Import CSV
            </button>
            
            <button
              onClick={() => setShowEmailSettings(true)}
              className="bg-green-600 text-white px-6 py-3 rounded-lg flex items-center gap-2 hover:bg-green-700"
            >
              <Settings className="h-5 w-5" />
              Email Settings
            </button>
          </div>
          
          <div className="mt-4 flex items-center gap-4 text-sm text-gray-600">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4" />
              <span>Storage: {storageInfo.percentage.toFixed(0)}% used</span>
            </div>
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4" />
              <span>{jobs.length} customers</span>
            </div>
            {lastSaved && (
              <div className="flex items-center gap-2">
                <Save className="h-4 w-4" />
                <span>Last saved: {lastSaved.toLocaleTimeString()}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modals */}
      {showAddForm && (
        <JobForm
          onSave={handleSaveJob}
          onCancel={() => setShowAddForm(false)}
        />
      )}

      {editingJob && (
        <JobForm
          job={editingJob}
          onSave={handleSaveJob}
          onCancel={() => setEditingJob(null)}
        />
      )}

      {showDataManager && <DataManagerModal />}
    </div>
  );
};

export default SepticManagementSystem;