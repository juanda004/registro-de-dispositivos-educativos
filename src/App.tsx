/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  collection, 
  addDoc, 
  onSnapshot, 
  query, 
  orderBy, 
  where,
  limit,
  deleteDoc,
  getDocs,
  Timestamp,
  doc,
  getDocFromServer,
  setDoc
} from 'firebase/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  GithubAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  onAuthStateChanged, 
  signOut,
  getAuth,
  User
} from 'firebase/auth';
import { db, auth } from './firebase';
import firebaseConfig from '../firebase-applet-config.json';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Toaster } from '@/components/ui/sonner';
import { toast } from 'sonner';
import { 
  PlusCircle, 
  LogOut, 
  LogIn, 
  Laptop, 
  Smartphone,
  Users, 
  History, 
  ClipboardCheck,
  Search,
  UserPlus,
  Monitor,
  CheckCircle2,
  ScanLine,
  ArrowRightLeft,
  Settings,
  Mail,
  Github,
  Chrome,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  ArrowLeft,
  Calendar as CalendarIcon,
  FileSpreadsheet,
  Trash2,
  PackagePlus,
  UserPlus2
} from 'lucide-react';
import { format, startOfDay, endOfDay, addDays, subDays, startOfWeek, endOfWeek, startOfMonth, endOfMonth, isWithinInterval } from 'date-fns';
import { es } from 'date-fns/locale';
import { motion, AnimatePresence } from 'motion/react';
import * as XLSX from 'xlsx';

// --- Types ---
interface Staff {
  id: string;
  staffCode: string;
  firstName: string;
  lastName: string;
  email: string;
  department: string;
  position?: string;
}

interface Device {
  id: string;
  staffId: string;
  type: 'Laptop' | 'Tablet' | 'Other';
  brand: string;
  model?: string;
  serialNumber: string;
}

interface EntryLog {
  id: string;
  deviceId: string;
  staffId: string;
  timestamp: Timestamp;
  type: 'Entry' | 'Exit';
  notes?: string;
}

// --- Error Handling ---
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: any;
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errorMessage = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: errorMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    },
    operationType,
    path
  };
  console.error('Firestore Error details:', errInfo);
  
  if (errorMessage.includes('insufficient permissions')) {
    toast.error("Error: Permisos insuficientes. Verifique que es administrador.");
  } else {
    toast.error(`Error: ${errorMessage}`);
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdminMode, setIsAdminMode] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [users, setUsers] = useState<any[]>([]);
  const [newUser, setNewUser] = useState({ email: '', password: '', role: 'admin' });
  const [dateRange, setDateRange] = useState({ 
    start: startOfDay(new Date()), 
    end: endOfDay(new Date()) 
  });
  const [activePreset, setActivePreset] = useState<'today' | 'week' | 'month' | 'custom'>('today');
  const [adminSearch, setAdminSearch] = useState('');
  
  // Collections for Admin
  const [staff, setStaff] = useState<Staff[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [logs, setLogs] = useState<EntryLog[]>([]);
  
  // Kiosk State
  const [kioskCode, setKioskCode] = useState('');
  const [kioskStaff, setKioskStaff] = useState<Staff | null>(null);
  const [kioskDevices, setKioskDevices] = useState<Device[]>([]);
  const [kioskStep, setKioskStep] = useState<'input' | 'registration' | 'selection' | 'success'>('input');
  const [lastAction, setLastAction] = useState<EntryLog | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form states for Admin & Kiosk Self-Registration
  const [newStaff, setNewStaff] = useState({ staffCode: '', firstName: '', lastName: '', email: '', department: '', position: '' });
  const [newDevice, setNewDevice] = useState({ staffId: '', type: 'Laptop' as const, brand: '', model: '', serialNumber: '' });

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
      if (!u) setIsAdminMode(false);
    });
    return () => unsubscribe();
  }, []);

  // Data listeners (Only for Admin Mode)
  useEffect(() => {
    if (!user || !isAdminMode) {
      setStaff([]);
      setDevices([]);
      setLogs([]);
      return;
    }

    const unsubStaff = onSnapshot(collection(db, 'staff'), 
      (snapshot) => setStaff(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Staff))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'staff')
    );

    const unsubDevices = onSnapshot(collection(db, 'devices'), 
      (snapshot) => setDevices(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Device))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'devices')
    );

    const qLogs = query(
      collection(db, 'logs'), 
      where('timestamp', '>=', Timestamp.fromDate(dateRange.start)),
      where('timestamp', '<=', Timestamp.fromDate(dateRange.end)),
      orderBy('timestamp', 'desc')
    );
    
    const unsubLogs = onSnapshot(qLogs, 
      (snapshot) => setLogs(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as EntryLog))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'logs')
    );

    const unsubUsers = onSnapshot(collection(db, 'users'), 
      (snapshot) => setUsers(snapshot.docs.map(d => ({ id: d.id, ...d.data() }))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    return () => {
      unsubStaff();
      unsubDevices();
      unsubLogs();
      unsubUsers();
    };
  }, [user, isAdminMode, dateRange]);

  const loginGoogle = async () => {
    try {
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      await verifyAdminRole(result.user);
    } catch (error: any) {
      if (error.code === 'auth/popup-closed-by-user') return;
      toast.error("Error al iniciar sesión con Google");
      console.error(error);
    }
  };

  const loginGithub = async () => {
    try {
      const result = await signInWithPopup(auth, new GithubAuthProvider());
      await verifyAdminRole(result.user);
    } catch (error: any) {
      if (error.code === 'auth/popup-closed-by-user') return;
      toast.error("Error al iniciar sesión con GitHub. Asegúrate de que esté habilitado en la consola de Firebase.");
      console.error(error);
    }
  };

  const setRangePreset = (preset: 'today' | 'week' | 'month') => {
    setActivePreset(preset);
    const now = new Date();
    if (preset === 'today') {
      setDateRange({ start: startOfDay(now), end: endOfDay(now) });
    } else if (preset === 'week') {
      setDateRange({ start: startOfDay(startOfWeek(now)), end: endOfDay(endOfWeek(now)) });
    } else if (preset === 'month') {
      setDateRange({ start: startOfDay(startOfMonth(now)), end: endOfDay(endOfMonth(now)) });
    }
  };

  const handleCustomDateChange = (field: 'start' | 'end', dateStr: string) => {
    setActivePreset('custom');
    const newDate = new Date(dateStr);
    if (field === 'start') {
      setDateRange(prev => ({ ...prev, start: startOfDay(newDate) }));
    } else {
      setDateRange(prev => ({ ...prev, end: endOfDay(newDate) }));
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const result = await signInWithEmailAndPassword(auth, loginForm.email, loginForm.password);
      await verifyAdminRole(result.user);
    } catch (error: any) {
      console.error("Auth Error:", error);
      let message = "Error de autenticación";
      
      switch (error.code) {
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
          message = "Credenciales inválidas. Verifica tu correo y contraseña.";
          break;
        case 'auth/user-not-found':
          message = "Usuario no registrado o acceso denegado.";
          break;
        case 'auth/invalid-email':
          message = "Formato de correo inválido";
          break;
        default:
          message = "Credenciales incorrectas o acceso no habilitado";
      }
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const verifyAdminRole = async (currentUser: User) => {
    const ownerEmail = 'aprendizsenancs@gmail.com'.toLowerCase();
    const fallbackOwner = 'admin@gmail.com'.toLowerCase();
    const userEmail = currentUser.email?.toLowerCase().trim();

    if (userEmail === ownerEmail || userEmail === fallbackOwner) {
      setIsAdminMode(true);
      setShowLoginModal(false);
      return;
    }

    try {
      const userDoc = await getDocFromServer(doc(db, 'users', currentUser.uid));
      if (userDoc.exists() && userDoc.data().role === 'admin') {
        setIsAdminMode(true);
        setShowLoginModal(false);
        toast.success("Bienvenido al panel de administración");
      } else {
        await signOut(auth);
        toast.error("No tienes permisos de administrador. Contacta al propietario.");
      }
    } catch (error) {
      console.error("Role Verification Error:", error);
      await signOut(auth);
      toast.error("Error al verificar permisos. Usuario no autorizado.");
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newUser.password.length < 6) {
      toast.error("La contraseña debe tener al menos 6 caracteres");
      return;
    }
    setIsSubmitting(true);
    
    // Pattern to create a user without signing out the current admin:
    // We initialize a temporary secondary Firebase app.
    const secondaryApp = initializeApp(firebaseConfig, "Secondary");
    const secondaryAuth = getAuth(secondaryApp);

    try {
      // 1. Create the Auth user
      const userCredential = await createUserWithEmailAndPassword(
        secondaryAuth, 
        newUser.email, 
        newUser.password
      );
      
      const newUid = userCredential.user.uid;

      // 2. Save the role in Firestore using the new UID as document ID
      await setDoc(doc(db, 'users', newUid), {
        email: newUser.email,
        role: newUser.role,
        createdAt: Timestamp.now(),
        createdBy: user?.email
      });

      toast.success(`Usuario ${newUser.email} creado y delegado correctamente`);
      setNewUser({ email: '', password: '', role: 'admin' });
    } catch (error: any) {
      console.error("User Creation Error:", error);
      let message = "Error al crear usuario";
      if (error.code === 'auth/email-already-in-use') message = "El correo ya está registrado en el sistema";
      if (error.code === 'auth/invalid-email') message = "Formato de correo inválido";
      if (error.code === 'auth/operation-not-allowed') {
        message = "DEBES ACTIVAR 'Email/Password' en Firebase Console > Authentication > Sign-in method";
      }
      toast.error(message, { duration: 6000 });
    } finally {
      // Clean up the secondary app
      deleteApp(secondaryApp);
      setIsSubmitting(false);
    }
  };

  const handleDeleteUser = async (userId: string, userEmail: string) => {
    const ownerEmail = 'aprendizsenancs@gmail.com'.toLowerCase();
    const fallbackOwner = 'admin@gmail.com'.toLowerCase();
    
    if (userEmail.toLowerCase() === ownerEmail || userEmail.toLowerCase() === fallbackOwner) {
      toast.error("No se puede eliminar al propietario principal");
      return;
    }
    
    if (!window.confirm(`¿Seguro que desea revocar el acceso a ${userEmail}?`)) return;
    
    try {
      await deleteDoc(doc(db, 'users', userId));
      toast.success("Usuario eliminado correctamente");
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'users');
    }
  };

  const handleUpdateUserRole = async (userId: string, newRole: string) => {
    try {
      await setDoc(doc(db, 'users', userId), { role: newRole }, { merge: true });
      toast.success("Rol de usuario actualizado");
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'users');
    }
  };

  const logout = () => {
    signOut(auth);
    setIsAdminMode(false);
  };

  // Kiosk Actions
  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = kioskCode.trim().toUpperCase();
    if (!code || isSubmitting) return;

    setIsSubmitting(true);
    try {
      console.log("Kiosk: Searching for code:", code);
      
      // 1. Try to find by Device Serial Number
      const qDevice = query(collection(db, 'devices'), where('serialNumber', '==', code));
      const deviceSnap = await getDocs(qDevice);

      if (!deviceSnap.empty) {
        console.log("Kiosk: Device found by serial");
        const deviceData = { id: deviceSnap.docs[0].id, ...deviceSnap.docs[0].data() } as Device;
        // Find associated staff
        const staffDoc = await getDocFromServer(doc(db, 'staff', deviceData.staffId));
        if (staffDoc.exists()) {
          const staffData = { id: staffDoc.id, ...staffDoc.data() } as Staff;
          setKioskStaff(staffData);
          setKioskDevices([deviceData]);
          
          // --- SMART TOGGLE LOGIC ---
          // Fetch logs for THIS device. We'll find the last one in JS to avoid index requirement
          const qLogs = query(
            collection(db, 'logs'), 
            where('deviceId', '==', deviceData.id),
            limit(10) // Just get a few to find the most recent
          );
          const logsSnap = await getDocs(qLogs);
          
          let nextType: 'Entry' | 'Exit' = 'Entry'; 
          if (!logsSnap.empty) {
            // Find max timestamp manually
            const sortedLogs = logsSnap.docs.map(d => d.data()).sort((a, b) => b.timestamp.toMillis() - a.timestamp.toMillis());
            const lastLog = sortedLogs[0];
            nextType = lastLog.type === 'Entry' ? 'Exit' : 'Entry';
          }

          // Register Action Automatically
          const logData = {
            deviceId: deviceData.id,
            staffId: staffData.id,
            timestamp: Timestamp.now(),
            type: nextType,
            notes: "Registro automático (Escáner)"
          };
          
          await addDoc(collection(db, 'logs'), logData);
          setLastAction({ ...logData, id: 'temp' });
          setKioskStep('success');
          
          toast.success(`${nextType === 'Entry' ? 'INGRESO' : 'SALIDA'} REGISTRADO`);

          setTimeout(() => {
            resetKiosk();
          }, 3000);
          
          return;
        }
      }

      // 2. If not found by Serial, try to find by Staff Code
      console.log("Kiosk: Serial not found, searching by staff code...");
      const qStaff = query(collection(db, 'staff'), where('staffCode', '==', code));
      const staffSnap = await getDocs(qStaff);
      
      if (!staffSnap.empty) {
        console.log("Kiosk: Staff found");
        const staffData = { id: staffSnap.docs[0].id, ...staffSnap.docs[0].data() } as Staff;
        setKioskStaff(staffData);

        const qD = query(collection(db, 'devices'), where('staffId', '==', staffData.id));
        const devicesSnap = await getDocs(qD);
        const devicesList = devicesSnap.docs.map(d => ({ id: d.id, ...d.data() } as Device));
        
        setKioskDevices(devicesList);

        // --- AUTOMATIC APPROVAL FOR STAFF WITH ONE DEVICE ---
        if (devicesList.length === 1) {
          console.log("Kiosk: Staff has exactly one device, logging automatically");
          const soleDevice = devicesList[0];
          
          // Determine next type
          const qL = query(collection(db, 'logs'), where('deviceId', '==', soleDevice.id), limit(5));
          const lSnap = await getDocs(qL);
          let nType: 'Entry' | 'Exit' = 'Entry';
          if (!lSnap.empty) {
            const sLogs = lSnap.docs.map(d => d.data()).sort((a, b) => b.timestamp.toMillis() - a.timestamp.toMillis());
            nType = sLogs[0].type === 'Entry' ? 'Exit' : 'Entry';
          }

          const lData = {
            deviceId: soleDevice.id,
            staffId: staffData.id,
            timestamp: Timestamp.now(),
            type: nType,
            notes: "Automático por ID docente"
          };
          await addDoc(collection(db, 'logs'), lData);
          setLastAction({ ...lData, id: 'temp' });
          setKioskStep('success');
          toast.success(`${nType === 'Entry' ? 'INGRESO' : 'SALIDA'} REGISTRADO`);
          setTimeout(() => resetKiosk(), 3000);
          return;
        }

        setKioskStep('selection');
        return;
      }

      // 3. If neither found, start registration flow
      console.log("Kiosk: No results found, opening registration");
      setNewStaff({ ...newStaff, staffCode: code });
      setNewDevice({ ...newDevice, serialNumber: code });
      setKioskStep('registration');
    } catch (error: any) {
      console.error("Kiosk Error:", error);
      toast.error(`Error al buscar información: ${error.message || 'Error desconocido'}`);
      setKioskCode(''); // Reset to try again
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleKioskRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      // 1. Create Staff
      const staffRef = await addDoc(collection(db, 'staff'), newStaff);
      const staffData = { id: staffRef.id, ...newStaff } as Staff;
      
      // 2. Create Initial Device
      const deviceData = { ...newDevice, staffId: staffRef.id };
      const deviceRef = await addDoc(collection(db, 'devices'), deviceData);
      const finalDevice = { id: deviceRef.id, ...deviceData } as Device;

      setKioskStaff(staffData);
      setKioskDevices([finalDevice]);
      
      // 3. Automatically Log First Entry
      const logData = {
        deviceId: finalDevice.id,
        staffId: staffData.id,
        timestamp: Timestamp.now(),
        type: 'Entry' as const,
        notes: "Primer ingreso (Auto-registro)"
      };
      await addDoc(collection(db, 'logs'), logData);
      setLastAction({ ...logData, id: 'temp' });
      setKioskStep('success');

      toast.success("Perfil y equipo registrados. ¡Bienvenido!");
      
      setTimeout(() => {
        resetKiosk();
      }, 3000);
      
      // Reset forms
      setNewStaff({ staffCode: '', firstName: '', lastName: '', email: '', department: '', position: '' });
      setNewDevice({ staffId: '', type: 'Laptop', brand: '', model: '', serialNumber: '' });
    } catch (error) {
      toast.error("Error en el registro autónomo");
      console.error(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleKioskLog = async (device: Device, type: 'Entry' | 'Exit') => {
    if (!kioskStaff) return;
    try {
      const logData = {
        deviceId: device.id,
        staffId: kioskStaff.id,
        timestamp: Timestamp.now(),
        type,
        notes: "Registrado vía Kiosco"
      };
      await addDoc(collection(db, 'logs'), logData);
      setLastAction({ ...logData, id: 'temp' });
      setKioskStep('success');
      
      setTimeout(() => {
        resetKiosk();
      }, 3000);
    } catch (error) {
      toast.error("Error al registrar movimiento");
    }
  };

  const resetKiosk = () => {
    setKioskCode('');
    setKioskStaff(null);
    setKioskDevices([]);
    setKioskStep('input');
    setLastAction(null);
  };

  // Admin Actions
  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const staffToSave = {
        ...newStaff,
        staffCode: newStaff.staffCode || `ID-${Math.floor(100000 + Math.random() * 900000)}`
      };
      await addDoc(collection(db, 'staff'), staffToSave);
      toast.success("Personal registrado correctamente");
      setNewStaff({ staffCode: '', firstName: '', lastName: '', email: '', department: '', position: '' });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'staff');
    }
  };

  const handleAddDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addDoc(collection(db, 'devices'), newDevice);
      toast.success("Dispositivo vinculado correctamente");
      setNewDevice({ staffId: '', type: 'Laptop', brand: '', model: '', serialNumber: '' });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'devices');
    }
  };

  const handleDeleteStaff = async (staffId: string) => {
    console.log("handleDeleteStaff called for ID:", staffId);
    if (!window.confirm("¿Está seguro de eliminar a este docente? Se perderá todo su historial.")) {
      console.log("handleDeleteStaff canceled by user");
      return;
    }
    try {
      console.log("Attempting to delete staff doc:", staffId);
      await deleteDoc(doc(db, 'staff', staffId));
      toast.success("Docente eliminado");
    } catch (error) {
      console.error("Error in handleDeleteStaff:", error);
      handleFirestoreError(error, OperationType.DELETE, 'staff');
    }
  };

  const handleDeleteDevice = async (deviceId: string) => {
    console.log("handleDeleteDevice called for ID:", deviceId);
    if (!window.confirm("¿Está seguro de eliminar este equipo?")) {
      console.log("handleDeleteDevice canceled by user");
      return;
    }
    try {
      console.log("Attempting to delete device doc:", deviceId);
      await deleteDoc(doc(db, 'devices', deviceId));
      toast.success("Equipo eliminado");
    } catch (error) {
      console.error("Error in handleDeleteDevice:", error);
      handleFirestoreError(error, OperationType.DELETE, 'devices');
    }
  };

  const handleDeleteLog = async (logId: string) => {
    console.log("handleDeleteLog called for ID:", logId);
    if (!window.confirm("¿Está seguro de eliminar este registro del historial?")) {
      console.log("handleDeleteLog canceled by user");
      return;
    }
    try {
      console.log("Attempting to delete log doc:", logId);
      await deleteDoc(doc(db, 'logs', logId));
      toast.success("Registro eliminado");
    } catch (error) {
      console.error("Error in handleDeleteLog:", error);
      handleFirestoreError(error, OperationType.DELETE, 'logs');
    }
  };

  const handleExport = () => {
    if (logs.length === 0) {
      toast.error("No hay registros para exportar");
      return;
    }

    const exportData = logs.map(log => {
      const s = staff.find(x => x.id === log.staffId);
      const d = devices.find(x => x.id === log.deviceId);
      return {
        'Fecha': format(log.timestamp.toDate(), 'yyyy-MM-dd HH:mm:ss'),
        'Docente': s ? `${s.firstName} ${s.lastName}` : 'N/A',
        'Departamento': s?.department || 'N/A',
        'Staff Code': s?.staffCode || 'N/A',
        'Dispositivo': d?.brand || 'N/A',
        'Serial/Placa': d?.serialNumber || 'N/A',
        'Operación': log.type === 'Entry' ? 'Ingreso' : 'Salida',
        'Notas': log.notes || ''
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Registros");
    
    // Auto-size columns
    const max_width = exportData.reduce((w, r) => Math.max(w, String(r.Docente).length), 10);
    worksheet["!cols"] = [ { wch: 20 }, { wch: max_width }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 20 }, { wch: 10 }, { wch: 25 } ];

    XLSX.writeFile(workbook, `Reporte_Equipos_${format(new Date(), 'yyyyMMdd_HHmm')}.xlsx`);
    toast.success("Excel descargado correctamente");
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-white">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-ink"></div>
      </div>
    );
  }

  // --- KIOSK VIEW ---
  if (!isAdminMode) {
    return (
      <div className="min-h-screen bg-white text-ink flex flex-col p-4 md:p-10 lg:p-16">
        <Toaster position="top-center" richColors />
        
        <header className="flex justify-between items-baseline mb-12">
          <div>
            <h1 className="bold-header">CHECK-IN</h1>
            <p className="font-mono text-sm uppercase tracking-widest mt-2">INGRESO / SALIDA DE EQUIPOS</p>
          </div>
          <button 
            onClick={() => setShowLoginModal(true)}
            className="p-2 border-2 border-ink hover:bg-muted-bg transition-colors"
            title="Panel de Administración"
          >
            <Settings className="h-5 w-5" />
          </button>
        </header>

        {showLoginModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-white border-4 border-ink p-8 w-full max-w-md shadow-[12px_12px_0px_0px_rgba(0,0,0,1)]"
            >
              <div className="flex justify-between items-center mb-8">
                <h2 className="text-3xl font-black uppercase">Acceso Admin</h2>
                <button onClick={() => setShowLoginModal(false)} className="hover:rotate-90 transition-transform">
                  <PlusCircle className="h-8 w-8 rotate-45" />
                </button>
              </div>

              <div className="space-y-4">
                <Button 
                  onClick={loginGoogle}
                  className="w-full bg-white text-ink border-2 border-ink hover:bg-muted-bg rounded-none font-black flex justify-center items-center gap-3 py-6"
                >
                  <Chrome className="h-5 w-5" /> Iniciar con Google
                </Button>
                
                <Button 
                  onClick={loginGithub}
                  className="w-full bg-[#24292e] text-white hover:bg-black rounded-none font-black flex justify-center items-center gap-3 py-6"
                >
                  <Github className="h-5 w-5" /> Iniciar con GitHub
                </Button>

                <div className="relative py-4">
                  <div className="absolute inset-0 flex items-center"><span className="w-full border-t-2 border-ink/10"></span></div>
                  <div className="relative flex justify-center text-xs uppercase font-black"><span className="bg-white px-4">Correo y Contraseña</span></div>
                </div>

                <form onSubmit={handleEmailAuth} className="space-y-4">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase">Correo Electrónico</Label>
                    <input 
                      type="email"
                      required
                      className="w-full border-2 border-ink p-3 font-mono text-sm outline-none focus:bg-muted-bg"
                      value={loginForm.email}
                      onChange={e => setLoginForm({...loginForm, email: e.target.value})}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase">Contraseña</Label>
                    <input 
                      type="password"
                      required
                      className="w-full border-2 border-ink p-3 font-mono text-sm outline-none focus:bg-muted-bg"
                      value={loginForm.password}
                      onChange={e => setLoginForm({...loginForm, password: e.target.value})}
                    />
                  </div>
                  
                  <Button type="submit" disabled={isSubmitting} className="w-full bg-ink text-white rounded-none font-black uppercase py-6">
                    {isSubmitting ? 'Verificando...' : 'Iniciar Sesión'}
                  </Button>
                </form>
              </div>
            </motion.div>
          </div>
        )}

        <main className="flex-1 flex flex-col items-center justify-center max-w-4xl mx-auto w-full">
          <AnimatePresence mode="wait">
            {kioskStep === 'input' && (
              <motion.div 
                key="input"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="w-full space-y-12 text-center"
              >
                <div className="space-y-4">
                  <h2 className="text-6xl font-[900] uppercase tracking-tighter">Ingresa tu equipo</h2>
                  <p className="text-xl font-bold opacity-50 uppercase">Escanea el código o serial de tu PC</p>
                </div>

                <form onSubmit={handleScan} className="relative group">
                  {isSubmitting ? (
                    <div className="absolute inset-x-0 -bottom-2 flex justify-center">
                      <motion.div 
                        initial={{ width: 0 }}
                        animate={{ width: "100%" }}
                        transition={{ duration: 0.5, repeat: Infinity }}
                        className="h-2 bg-accent"
                      />
                    </div>
                  ) : (
                    <ScanLine className="absolute left-6 top-1/2 -translate-y-1/2 h-10 w-10 opacity-30 group-focus-within:text-accent transition-colors" />
                  )}
                  <input 
                    autoFocus
                    disabled={isSubmitting}
                    className="w-full border-b-8 border-ink text-center py-8 text-7xl font-[900] outline-none tracking-tighter placeholder:opacity-10 bg-transparent disabled:opacity-50 transition-all"
                    placeholder="000-000"
                    value={kioskCode}
                    onChange={(e) => setKioskCode(e.target.value.toUpperCase())}
                  />
                  <button type="submit" className="hidden">Submit</button>
                </form>
                
                <div className="barcode-decoration mx-auto w-64 h-12 bg-ink"></div>
              </motion.div>
            )}

            {kioskStep === 'registration' && (
              <motion.div 
                key="registration"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="w-full max-w-2xl space-y-8"
              >
                <div className="border-l-8 border-accent pl-8 py-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <h2 className="text-4xl font-[900] uppercase">Nuevo Registro</h2>
                      <p className="font-mono text-lg uppercase tracking-wider opacity-50">Documento: <span className="text-accent font-black">{newStaff.staffCode}</span></p>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleKioskRegister} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="label-bold">Nombre</Label>
                      <input 
                        required 
                        className="big-input-bold"
                        value={newStaff.firstName}
                        onChange={e => setNewStaff({ ...newStaff, firstName: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="label-bold">Apellido</Label>
                      <input 
                        required 
                        className="big-input-bold"
                        value={newStaff.lastName}
                        onChange={e => setNewStaff({ ...newStaff, lastName: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="label-bold">Área / Departamento</Label>
                      <input 
                        required 
                        className="big-input-bold"
                        value={newStaff.department}
                        onChange={e => setNewStaff({ ...newStaff, department: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="label-bold">Correo (Opcional)</Label>
                      <input 
                        type="email"
                        className="big-input-bold"
                        value={newStaff.email}
                        onChange={e => setNewStaff({ ...newStaff, email: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="pt-4 border-t-2 border-ink/10">
                    <p className="text-xs font-black uppercase opacity-50 mb-4">Datos del Primer Equipo</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label className="label-bold">Marca del Equipo</Label>
                        <input 
                          required 
                          className="big-input-bold"
                          placeholder="Ej: Dell, HP"
                          value={newDevice.brand}
                          onChange={e => setNewDevice({ ...newDevice, brand: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="label-bold">S/N - Placa</Label>
                        <input 
                          required 
                          className="big-input-bold"
                          placeholder="Número de serie"
                          value={newDevice.serialNumber}
                          onChange={e => setNewDevice({ ...newDevice, serialNumber: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-4">
                    <Button 
                      type="button" 
                      variant="outline" 
                      onClick={resetKiosk} 
                      disabled={isSubmitting}
                      className="flex-1 border-ink border-2 rounded-none font-black uppercase py-6"
                    >
                      Cancelar
                    </Button>
                    <Button 
                      type="submit" 
                      disabled={isSubmitting}
                      className="flex-1 bg-accent hover:bg-blue-700 text-white rounded-none font-black uppercase py-6"
                    >
                      {isSubmitting ? 'Procesando...' : 'Completar Registro'}
                    </Button>
                  </div>
                </form>
              </motion.div>
            )}

            {kioskStep === 'selection' && kioskStaff && (
              <motion.div 
                key="selection"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.05 }}
                className="w-full space-y-10"
              >
                <div className="border-l-8 border-ink pl-8 py-4">
                  <h2 className="text-4xl font-[900] uppercase">{kioskStaff.firstName} {kioskStaff.lastName}</h2>
                  <p className="font-mono text-lg uppercase tracking-wider">{kioskStaff.department}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {kioskDevices.map(device => (
                    <Card key={device.id} className="rounded-none border-4 border-ink p-6 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] hover:translate-x-1 hover:translate-y-1 hover:shadow-none transition-all">
                      <div className="space-y-6">
                        <div className="flex justify-between items-start">
                          <div>
                            <p className="text-xs font-black uppercase opacity-50">{device.type}</p>
                            <h3 className="text-2xl font-[900] mt-1">{device.brand}</h3>
                            <p className="font-mono text-sm uppercase">{device.model}</p>
                          </div>
                          <Laptop className="h-10 w-10" />
                        </div>
                        
                        <div className="grid grid-cols-2 gap-4">
                          <button 
                            onClick={() => handleKioskLog(device, 'Entry')}
                            className="bg-ink text-white font-black py-4 uppercase text-xs hover:bg-black transition-colors"
                          >
                            Ingreso
                          </button>
                          <button 
                            onClick={() => handleKioskLog(device, 'Exit')}
                            className="bg-accent text-white font-black py-4 uppercase text-xs hover:bg-blue-700 transition-colors"
                          >
                            Salida
                          </button>
                        </div>
                      </div>
                    </Card>
                  ))}
                  {kioskDevices.length === 0 && (
                    <div className="col-span-full py-20 border-4 border-dashed border-ink/20 text-center font-mono uppercase tracking-widest text-ink/30">
                      No tienes equipos registrados
                    </div>
                  )}
                </div>

                <Button variant="outline" onClick={resetKiosk} className="w-full border-ink border-2 rounded-none font-black uppercase py-4">
                  Cancelar
                </Button>
              </motion.div>
            )}

            {kioskStep === 'success' && (
              <motion.div 
                key="success"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                className="text-center space-y-8"
              >
                <div className="flex justify-center">
                  <motion.div
                    initial={{ rotate: -20, scale: 0 }}
                    animate={{ rotate: 0, scale: 1 }}
                    transition={{ type: "spring", damping: 10 }}
                  >
                    <CheckCircle2 className="h-64 w-64 text-green-500" />
                  </motion.div>
                </div>
                <div className="space-y-4">
                  <h2 className="text-7xl font-[900] uppercase tracking-tighter">
                    {lastAction?.type === 'Entry' ? 'Ingreso Registrado' : 'Salida Registrada'}
                  </h2>
                  <p className="text-2xl font-bold opacity-50 uppercase">Operación completada exitosamente</p>
                </div>
                <div className="barcode-decoration mx-auto h-8 w-48 opacity-20"></div>
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        <footer className="mt-auto pt-10 border-t-2 border-ink flex justify-between items-center text-[10px] font-black uppercase tracking-widest opacity-30">
          <div>Campus Educativo • Gestión de Activos</div>
          <div>Version 2.0 Bold Typography</div>
        </footer>
      </div>
    );
  }

  // --- ADMIN VIEW ---
  return (
    <div className="min-h-screen bg-white text-ink flex flex-col">
      <Toaster position="top-center" richColors />
      
      {/* Admin Header */}
      <header className="border-b-2 border-ink p-10 md:px-16 bg-muted-bg flex flex-col md:flex-row justify-between items-baseline gap-4">
        <div>
          <h1 className="bold-header">ADMIN</h1>
          <p className="font-mono text-sm uppercase tracking-widest mt-2">PANEL DE GESTIÓN DE PERSONAL Y EQUIPOS</p>
        </div>
        
        <div className="text-right flex items-center gap-6">
          <div className="hidden sm:block">
            <div className="text-2xl font-[900]">{user.displayName}</div>
            <div className="text-[10px] uppercase font-bold opacity-50 tracking-wider">MODO ADMINISTRADOR</div>
          </div>
          <div className="flex gap-2">
            <Button 
              variant="outline" 
              onClick={() => setIsAdminMode(false)}
              className="rounded-none border-2 border-ink font-black uppercase text-xs gap-2"
            >
              Kiosco
            </Button>
            <Button 
              variant="destructive" 
              onClick={logout}
              className="rounded-none font-black uppercase text-xs"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-[450px_1fr]">
        {/* Left Panel: Registration Forms */}
        <div className="p-10 md:p-16 border-r-0 lg:border-r-2 border-ink space-y-12">
          <Tabs defaultValue="registration" className="w-full">
            <TabsList className="grid grid-cols-2 gap-1 w-full bg-muted-bg border-2 border-ink rounded-none p-1 mb-8">
              <TabsTrigger value="registration" className="rounded-none data-[state=active]:bg-ink data-[state=active]:text-white uppercase font-black text-[10px]">Registro</TabsTrigger>
              <TabsTrigger value="history" className="rounded-none data-[state=active]:bg-ink data-[state=active]:text-white uppercase font-black text-[10px]">Bitácora</TabsTrigger>
              <TabsTrigger value="devices_list" className="rounded-none data-[state=active]:bg-ink data-[state=active]:text-white uppercase font-black text-[10px]">Equipos</TabsTrigger>
              <TabsTrigger value="users" className="rounded-none data-[state=active]:bg-ink data-[state=active]:text-white uppercase font-black text-[10px]">Accesos</TabsTrigger>
            </TabsList>

            <TabsContent value="registration" className="space-y-12">
              {/* Person Form */}
              <section className="space-y-6">
                <div className="flex items-center gap-4">
                  <div className="h-4 w-1 bg-ink"></div>
                  <h3 className="text-xs font-black uppercase opacity-40">1. Datos Personales</h3>
                </div>
                <form onSubmit={handleAddStaff} className="space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="label-bold">Nombre</Label>
                      <input 
                        required 
                        className="big-input-bold"
                        value={newStaff.firstName}
                        onChange={e => setNewStaff({ ...newStaff, firstName: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="label-bold">Apellido</Label>
                      <input 
                        required 
                        className="big-input-bold"
                        value={newStaff.lastName}
                        onChange={e => setNewStaff({ ...newStaff, lastName: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label className="label-bold">Departamento / Área</Label>
                    <input 
                      required 
                      className="big-input-bold"
                      placeholder="Ej: Sistemas, Docencia..."
                      value={newStaff.department}
                      onChange={e => setNewStaff({ ...newStaff, department: e.target.value })}
                    />
                  </div>
                  <button type="submit" className="submit-btn-bold w-full flex justify-center items-center gap-3">
                    <UserPlus2 className="h-5 w-5" /> Registrar Persona
                  </button>
                </form>
              </section>

              <div className="relative py-4">
                <div className="absolute inset-0 flex items-center"><span className="w-full border-t-2 border-ink opacity-10"></span></div>
                <div className="relative flex justify-center text-[10px] uppercase font-black"><span className="bg-white px-4 opacity-30">Vincular Equipos</span></div>
              </div>

              {/* Device Form */}
              <section className="space-y-6 bg-accent/5 p-6 border-2 border-accent/10">
                <div className="flex items-center gap-4">
                  <div className="h-4 w-1 bg-accent"></div>
                  <h3 className="text-xs font-black uppercase text-accent">2. Vincular Dispositivo</h3>
                </div>
                <form onSubmit={handleAddDevice} className="space-y-6">
                  <div className="space-y-2">
                    <Label className="label-bold">Propietario</Label>
                    <Select 
                      onValueChange={(val) => setNewDevice({ ...newDevice, staffId: val })}
                      value={newDevice.staffId}
                    >
                      <SelectTrigger className="big-input-bold h-auto px-0 opacity-50 focus:opacity-100 transition-opacity">
                        <SelectValue placeholder="Seleccione Propietario" />
                      </SelectTrigger>
                      <SelectContent className="rounded-none border-2 border-ink max-h-60 overflow-y-auto">
                        {staff.map(s => (
                          <SelectItem key={s.id} value={s.id} className="rounded-none capitalize">
                            {s.firstName.toLowerCase()} {s.lastName.toLowerCase()} ({s.staffCode})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="label-bold">Tipo</Label>
                      <Select 
                        onValueChange={(val) => setNewDevice({ ...newDevice, type: val as any })}
                        value={newDevice.type}
                      >
                        <SelectTrigger className="big-input-bold h-auto px-0">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-none border-2 border-ink">
                          <SelectItem value="Laptop">Laptop</SelectItem>
                          <SelectItem value="Smartphone">Smartphone/Tab</SelectItem>
                          <SelectItem value="Other">Otro</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label className="label-bold">S/N - Placa</Label>
                      <input 
                        required 
                        className="big-input-bold"
                        placeholder="Escanea placa..."
                        value={newDevice.serialNumber}
                        onChange={e => setNewDevice({ ...newDevice, serialNumber: e.target.value.toUpperCase() })}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="label-bold">Marca</Label>
                      <input 
                        required 
                        className="big-input-bold"
                        value={newDevice.brand}
                        onChange={e => setNewDevice({ ...newDevice, brand: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="label-bold">Modelo</Label>
                      <input 
                        className="big-input-bold"
                        value={newDevice.model}
                        onChange={e => setNewDevice({ ...newDevice, model: e.target.value })}
                      />
                    </div>
                  </div>
                  <button type="submit" className="submit-btn-bold w-full bg-accent text-white border-accent flex justify-center items-center gap-3">
                    <PackagePlus className="h-5 w-5" /> Vincular Equipo
                  </button>
                </form>
              </section>
            </TabsContent>

            <TabsContent value="history" className="space-y-8">
              <div className="bg-muted-bg border-4 border-ink p-6 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] space-y-6">
                <div>
                  <h3 className="text-xs font-black uppercase opacity-60 mb-4 flex items-center gap-2">
                    <CalendarIcon className="h-4 w-4" /> Filtros de Reporte
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    <button 
                      onClick={() => setRangePreset('today')}
                      className={`px-4 py-2 text-[10px] font-black uppercase border-2 border-ink transition-all ${activePreset === 'today' ? 'bg-ink text-white shadow-none' : 'bg-white hover:bg-muted-bg'}`}
                    >
                      Hoy
                    </button>
                    <button 
                      onClick={() => setRangePreset('week')}
                      className={`px-4 py-2 text-[10px] font-black uppercase border-2 border-ink transition-all ${activePreset === 'week' ? 'bg-ink text-white shadow-none' : 'bg-white hover:bg-muted-bg'}`}
                    >
                      Esta Semana
                    </button>
                    <button 
                      onClick={() => setRangePreset('month')}
                      className={`px-4 py-2 text-[10px] font-black uppercase border-2 border-ink transition-all ${activePreset === 'month' ? 'bg-ink text-white shadow-none' : 'bg-white hover:bg-muted-bg'}`}
                    >
                      Este Mes
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase opacity-60">Desde</Label>
                    <input 
                      type="date" 
                      className="w-full border-2 border-ink p-2 font-mono text-xs outline-none focus:bg-white bg-transparent"
                      value={format(dateRange.start, 'yyyy-MM-dd')}
                      onChange={(e) => handleCustomDateChange('start', e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase opacity-60">Hasta</Label>
                    <input 
                      type="date" 
                      className="w-full border-2 border-ink p-2 font-mono text-xs outline-none focus:bg-white bg-transparent"
                      value={format(dateRange.end, 'yyyy-MM-dd')}
                      onChange={(e) => handleCustomDateChange('end', e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center pt-4">
                <h2 className="section-title-bold m-0 text-xl">Bitácora de Actividad</h2>
                <Button onClick={handleExport} variant="outline" className="border-2 border-ink font-black uppercase text-[10px] h-8 gap-2">
                  <FileSpreadsheet className="h-4 w-4" /> Exportar Rango
                </Button>
              </div>

              <div className="space-y-4">
                {logs.length === 0 ? (
                  <div className="p-12 border-2 border-dashed border-ink/20 text-center space-y-4">
                    <History className="h-12 w-12 mx-auto opacity-20" />
                    <p className="text-xs font-black uppercase opacity-40">No hay movimientos registrados en este periodo</p>
                  </div>
                ) : (
                  logs.map(log => {
                    const s = staff.find(x => x.id === log.staffId);
                    const d = devices.find(x => x.id === log.deviceId);
                    return (
                      <div key={log.id} className="p-4 border-2 border-ink/10 flex justify-between items-center group hover:border-ink transition-colors relative">
                        <div className="flex items-center gap-4">
                          <button 
                            onClick={() => handleDeleteLog(log.id)}
                            className="p-2 text-red-500/30 hover:text-red-500 hover:bg-red-50 transition-colors rounded-none z-10"
                            title="Eliminar Registro"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                          <div>
                            <div className="font-black text-xs uppercase opacity-40">
                              {format(log.timestamp.toDate(), "d MMM • HH:mm", { locale: es })}
                            </div>
                            <div className="font-bold">{s?.firstName} {s?.lastName}</div>
                            <div className="text-[10px] font-mono opacity-50 uppercase">{d?.brand} | {d?.serialNumber}</div>
                          </div>
                        </div>
                        <Badge className={`rounded-none font-black uppercase text-[10px] ${log.type === 'Entry' ? 'bg-ink' : 'bg-accent'}`}>
                          {log.type === 'Entry' ? 'Ingreso' : 'Salida'}
                        </Badge>
                      </div>
                    );
                  })
                )}
              </div>
            </TabsContent>
            <TabsContent value="devices_list" className="space-y-6">
              <div className="flex justify-between items-center">
                <h2 className="section-title-bold m-0 text-xl">Equipos Registrados</h2>
                <Badge className="bg-ink text-white rounded-none">{devices.length}</Badge>
              </div>
              <div className="space-y-4">
                {devices.length === 0 ? (
                  <div className="p-12 border-2 border-dashed border-ink/20 text-center space-y-4">
                    <Laptop className="h-12 w-12 mx-auto opacity-20" />
                    <p className="text-xs font-black uppercase opacity-40">No hay equipos registrados</p>
                  </div>
                ) : (
                  devices.map(d => {
                    const owner = staff.find(s => s.id === d.staffId);
                    return (
                      <div key={d.id} className="p-4 border-2 border-ink/10 flex justify-between items-center bg-white group hover:border-ink transition-colors relative">
                        <div className="flex items-center gap-4">
                          <button 
                            onClick={() => handleDeleteDevice(d.id)}
                            className="p-2 text-red-500/30 hover:text-red-500 hover:bg-red-50 transition-colors rounded-none z-10"
                            title="Eliminar Equipo"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                          <div>
                            <div className="font-black text-xs uppercase">{d.brand} {d.model}</div>
                            <div className="text-[10px] font-mono opacity-50 uppercase">S/N: {d.serialNumber}</div>
                            <div className="mt-1 text-[9px] font-bold uppercase text-accent">
                              Asignado a: {owner ? `${owner.firstName} ${owner.lastName}` : 'Sin asignar'}
                            </div>
                          </div>
                        </div>
                        <Badge className="bg-muted-bg text-ink border border-ink/20 rounded-none text-[9px] uppercase font-black">
                          {d.type}
                        </Badge>
                      </div>
                    );
                  })
                )}
              </div>
            </TabsContent>
            <TabsContent value="users" className="space-y-8">
              <h2 className="section-title-bold">Delegar Acceso</h2>
              <p className="text-xs font-bold opacity-60 uppercase mb-4">Nota: El administrador debe haber habilitado 'Email Auth' en la consola de Firebase para que el usuario pueda ingresar.</p>
              
              <form onSubmit={handleCreateUser} className="space-y-8">
                <div className="space-y-2">
                  <Label className="label-bold">Correo del Delegado</Label>
                  <input 
                    type="email"
                    required 
                    className="big-input-bold"
                    placeholder="ejemplo@correo.com"
                    value={newUser.email}
                    onChange={e => setNewUser({ ...newUser, email: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label className="label-bold">Contraseña Asignada</Label>
                  <input 
                    type="password"
                    required 
                    className="big-input-bold"
                    placeholder="Mínimo 6 caracteres"
                    value={newUser.password}
                    onChange={e => setNewUser({ ...newUser, password: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label className="label-bold">Rol</Label>
                  <Select 
                    onValueChange={(val) => setNewUser({ ...newUser, role: val })}
                    value={newUser.role}
                  >
                    <SelectTrigger className="big-input-bold h-auto px-0 opacity-50 focus:opacity-100 transition-opacity">
                      <SelectValue placeholder="Seleccione Rol" />
                    </SelectTrigger>
                    <SelectContent className="rounded-none border-2 border-ink">
                      <SelectItem value="admin" className="rounded-none">Administrador Full</SelectItem>
                      <SelectItem value="viewer" className="rounded-none">Solo Lectura</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <button type="submit" disabled={isSubmitting} className="submit-btn-bold">
                  {isSubmitting ? 'Procesando...' : 'Autorizar Usuario'}
                </button>
              </form>

                <div className="pt-10 space-y-4">
                  <h3 className="font-black uppercase text-xs opacity-40">Usuarios Autorizados ({users.length})</h3>
                  {users.length === 0 && (
                    <div className="p-8 border-2 border-dashed border-ink/20 text-center text-xs uppercase font-bold opacity-40">
                      No hay otros usuarios registrados
                    </div>
                  )}
                  {users.map(u => (
                    <div key={u.id} className="p-4 border-2 border-ink/10 flex justify-between items-center group hover:border-ink transition-colors relative">
                      <div className="flex-1">
                        <div className="font-bold">{u.email}</div>
                        <div className="flex items-center gap-2 mt-1">
                          <div className="text-[10px] font-black uppercase opacity-40">Rol:</div>
                          {u.email === 'aprendizsenancs@gmail.com' ? (
                            <span className="text-[10px] font-black uppercase text-accent">Dueño</span>
                          ) : (
                            <Select 
                              onValueChange={(val) => handleUpdateUserRole(u.id, val)}
                              defaultValue={u.role}
                            >
                              <SelectTrigger className="h-6 text-[10px] font-black uppercase px-2 border-none bg-ink/5 hover:bg-ink/10 rounded-none w-24">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="rounded-none border-2 border-ink">
                                <SelectItem value="admin" className="rounded-none text-[10px] font-black uppercase">Admin</SelectItem>
                                <SelectItem value="viewer" className="rounded-none text-[10px] font-black uppercase">Lector</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {u.email === 'aprendizsenancs@gmail.com' ? (
                           <Badge className="bg-accent rounded-none">Dueño</Badge>
                        ) : (
                           <>
                             <Badge className="bg-ink rounded-none">Delegado</Badge>
                             <button 
                               onClick={() => handleDeleteUser(u.id, u.email)}
                               className="p-2 text-red-500/30 hover:text-red-500 hover:bg-red-50 transition-colors rounded-none"
                               title="Revocar Acceso"
                             >
                               <Trash2 className="h-4 w-4" />
                             </button>
                           </>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </TabsContent>
          </Tabs>
        </div>

        {/* Right Panel: Data Lists */}
        <div className="bg-muted-bg p-10 md:p-16 overflow-y-auto">
          <div className="space-y-20">
            {/* Integrated Assignment Board */}
            <section>
              <div className="flex flex-col md:flex-row justify-between items-baseline mb-10 gap-4">
                <h2 className="section-title-bold m-0 text-3xl">Control de Asignaciones</h2>
                <div className="relative w-full md:w-80">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 opacity-40" />
                  <input 
                    type="text"
                    placeholder="Buscar docente o equipo..."
                    className="w-full bg-white border-2 border-ink p-2 pl-10 text-xs font-bold uppercase outline-none focus:shadow-[4px_4px_00px_0px_rgba(0,0,0,1)] transition-all"
                    value={adminSearch}
                    onChange={(e) => setAdminSearch(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6">
                {staff
                  .filter(s => {
                    const search = adminSearch.toLowerCase();
                    const sDevices = devices.filter(d => d.staffId === s.id);
                    return s.firstName.toLowerCase().includes(search) || 
                           s.lastName.toLowerCase().includes(search) ||
                           s.staffCode.toLowerCase().includes(search) ||
                           sDevices.some(d => d.serialNumber.toLowerCase().includes(search) || d.brand.toLowerCase().includes(search));
                  })
                  .map(s => {
                    const sDevices = devices.filter(d => d.staffId === s.id);
                    return (
                      <Card key={s.id} className="rounded-none border-4 border-ink p-0 bg-white shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] overflow-hidden">
                        <div className="grid grid-cols-1 md:grid-cols-[1fr_2fr]">
                          {/* Person Info */}
                          <div className="p-6 border-b-2 md:border-b-0 md:border-r-2 border-ink bg-muted-bg/30 relative group/card">
                            <button 
                              onClick={() => handleDeleteStaff(s.id)}
                              className="absolute top-4 right-4 p-2 bg-white border-2 border-red-500 text-red-500 hover:bg-red-500 hover:text-white transition-colors z-20"
                              title="Eliminar Docente"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                            <div className="font-mono text-[10px] font-black text-accent mb-2">{s.staffCode}</div>
                            <h3 className="font-black uppercase text-2xl leading-none">{s.firstName} {s.lastName}</h3>
                            <div className="mt-4 space-y-1">
                              <div className="flex items-center gap-2 text-[10px] font-bold uppercase opacity-60">
                                <Users className="h-3 w-3" /> {s.department}
                              </div>
                              <div className="flex items-center gap-2 text-[10px] font-bold uppercase opacity-60">
                                <Mail className="h-3 w-3" /> {s.email || 'Sin correo'}
                              </div>
                            </div>
                            <Button 
                              onClick={() => setNewDevice({ ...newDevice, staffId: s.id })} 
                              variant="outline" 
                              className="w-full mt-6 border-2 border-ink rounded-none bg-white font-black uppercase text-[10px] h-8 gap-2"
                            >
                              <PlusCircle className="h-3 w-3" /> Añadir Equipo
                            </Button>
                          </div>
                          
                          {/* Linked Devices */}
                          <div className="p-6">
                            <div className="text-[10px] font-black uppercase opacity-40 mb-4 tracking-widest">Equipos Vinculados ({sDevices.length})</div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {sDevices.length === 0 ? (
                                <div className="col-span-full py-4 border-2 border-dashed border-ink/10 text-center text-[10px] font-black uppercase opacity-30 italic">
                                  Sin equipos asignados
                                </div>
                              ) : (
                                sDevices.map(d => (
                                  <div key={d.id} className="flex items-center gap-3 p-3 border-2 border-ink/10 bg-muted-bg/10 hover:border-ink transition-colors relative group/dev">
                                    <button 
                                      onClick={() => handleDeleteDevice(d.id)}
                                      className="absolute -top-2 -right-2 p-1 bg-white border border-red-500 text-red-500 hover:bg-red-500 hover:text-white transition-colors z-20"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                    <div className="p-2 bg-ink text-white">
                                      {d.type === 'Smartphone' ? <Smartphone className="h-4 w-4" /> : <Monitor className="h-4 w-4" />}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="font-black text-[10px] uppercase truncate">{d.brand} {d.model}</div>
                                      <div className="text-[10px] font-mono opacity-60 truncate">S/N: {d.serialNumber}</div>
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
              </div>
            </section>
          </div>
        </div>
      </main>

      {/* Admin Stat Footer */}
      <footer className="border-t-2 border-ink p-6 md:px-16 flex flex-wrap gap-12 bg-white">
        <div className="flex flex-col">
          <div className="text-2xl font-black">{logs.length}</div>
          <div className="text-[10px] uppercase font-bold opacity-50">Total Movimientos</div>
        </div>
        <div className="flex flex-col">
          <div className="text-2xl font-black">{staff.length}</div>
          <div className="text-[10px] uppercase font-bold opacity-50">Base Personal</div>
        </div>
        <div className="flex flex-col">
          <div className="text-2xl font-black">{devices.length}</div>
          <div className="text-[10px] uppercase font-bold opacity-50">Equipos Registrados</div>
        </div>
      </footer>
    </div>
  );
}
