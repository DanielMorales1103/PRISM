import type { Doctor, Institution, Pharmacy, UserProfile } from '@prism/shared';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Building2, Check, CheckCircle2, ChevronDown, CircleUserRound, MapPin, Pencil, Stethoscope, Trash2, UserCheck, Users } from 'lucide-react-native';
import { canAssignClients, canManageClients } from '../app/permissions';
import { SessionUser } from '../app/types';
import { api } from '../services/api';
import { loadToken } from '../services/session';
import { colors, radius, spacing } from '../theme/theme';
import { ConfirmationModal } from '../components/ConfirmationModal';

interface ClientsScreenProps {
  currentUser: SessionUser;
}

type ClientTab = 'doctors' | 'pharmacies' | 'institutions';
type CreateType = 'doctor' | 'pharmacy' | 'institution';
type ListFilter = 'active' | 'deleted';
type ManagedClient = Doctor | Pharmacy | (Institution & { ownerName?: string; purchaseManager?: string; mobilePhone?: string });
type ClientRow = Doctor | Pharmacy | Institution;
type ClientWithPurchases = ClientRow & { isCustomer?: boolean; purchases?: Array<{ productName: string; quantity: number }> };

interface ClientFormState {
  name: string;
  category: 'A' | 'B' | 'C' | 'cadena';
  collegiateNumber: string;
  specialty: string;
  subSpecialty: string;
  hospitalOrClinic: string;
  nit: string;
  ownerName: string;
  purchaseManager: string;
  address: string;
  clinicPhone: string;
  phone: string;
  mobilePhone: string;
  emailOrSocial: string;
  secretaryName: string;
  birthDate: string;
  secretaryBirthDate: string;
  ownerBirthDate: string;
  visitDays: string;
  visitHours: string;
}

const emptyForm: ClientFormState = {
  name: '',
  category: 'C',
  collegiateNumber: '',
  specialty: '',
  subSpecialty: '',
  hospitalOrClinic: '',
  nit: '',
  ownerName: '',
  purchaseManager: '',
  address: '',
  clinicPhone: '',
  phone: '',
  mobilePhone: '',
  emailOrSocial: '',
  secretaryName: '',
  birthDate: '',
  secretaryBirthDate: '',
  ownerBirthDate: '',
  visitDays: '',
  visitHours: '',
};

const tabLabels: Record<ClientTab, string> = {
  doctors: 'Medicos',
  pharmacies: 'Farmacias',
  institutions: 'Instituciones',
};

const typeLabels: Record<CreateType, string> = {
  doctor: 'Medico',
  pharmacy: 'Farmacia',
  institution: 'Institución',
};

export function ClientsScreen({ currentUser }: ClientsScreenProps) {
  const canEdit = canManageClients(currentUser.role);
  const [directoryWidth, setDirectoryWidth] = useState(1280);
  const [requests, setRequests] = useState<Awaited<ReturnType<typeof api.getClientRequests>>>([]);
  const [reviewing, setReviewing] = useState('');
  const [requestDetail, setRequestDetail] = useState<Awaited<ReturnType<typeof api.getClientRequests>>[number] | null>(null);
  const [requestEditing, setRequestEditing] = useState(false);
  const [requestData, setRequestData] = useState<Record<string, unknown>>({});
  const [requestRefresh, setRequestRefresh] = useState(0);
  useEffect(() => {
    if (!canEdit && currentUser.role !== 'visitador') return;
    let live = true;
    void loadToken().then((token) => token ? api.getClientRequests(token) : []).then((items) => { if (live) setRequests(items); }).catch(() => {});
    return () => { live = false; };
  }, [canEdit, currentUser.role, requestRefresh]);
  const reviewRequest = async (id: string, decision: 'approved' | 'rejected') => {
    if (reviewing) return;
    setReviewing(id);
    try {
      const token = await loadToken(); if (!token) throw new Error('Sesión no disponible.');
      await api.reviewClientRequest(token, id, decision, decision === 'approved' ? requestData : undefined);
      setRequestDetail(null);
      setRequests((items) => items.filter((item) => item.id !== id));
      setInstitutions((items) => [...items]);
      setConfirmation(decision === 'approved' ? 'Registro aprobado y asignado al visitador solicitante.' : 'Solicitud rechazada.');
    } catch (error) { setConfirmation(error instanceof Error ? error.message : 'No se pudo revisar.'); }
    finally { setReviewing(''); }
  };
  const canAssign = canAssignClients(currentUser.role);
  const [tab, setTab] = useState<ClientTab>('doctors');
  const [createType, setCreateType] = useState<CreateType>('doctor');
  const [listFilter, setListFilter] = useState<ListFilter>('active');
  const [showOnlyFree, setShowOnlyFree] = useState(false);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [form, setForm] = useState<ClientFormState>(emptyForm);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState<'success' | 'error'>('success');
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ doctors: { active: 0, free: 0 }, pharmacies: { active: 0, free: 0 }, institutions: { active: 0, free: 0 } });
  const [submitting, setSubmitting] = useState(false);
  const [pendingDeleteClient, setPendingDeleteClient] = useState<ManagedClient | null>(null);
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);
  const [createdClient, setCreatedClient] = useState<ManagedClient | null>(null);
  const [editingClient, setEditingClient] = useState<ManagedClient | null>(null);
  const [editType, setEditType] = useState<CreateType>('doctor');
  const [directoryPage, setDirectoryPage] = useState(1);
  const [directoryRows, setDirectoryRows] = useState<ClientRow[]>([]);
  const [directoryTotal, setDirectoryTotal] = useState(0);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [editForm, setEditForm] = useState<ClientFormState>(emptyForm);
  const [savingEdit, setSavingEdit] = useState(false);
  const [selectedAssignClientId, setSelectedAssignClientId] = useState('');
  const [selectedVisitadorId, setSelectedVisitadorId] = useState('');
  const [assigningClientId, setAssigningClientId] = useState<string | null>(null);
  const [assignmentSearch, setAssignmentSearch] = useState('');
  const [assignmentPage, setAssignmentPage] = useState(1);
  const [assignmentTotal, setAssignmentTotal] = useState(0);
  const [assignmentLoading, setAssignmentLoading] = useState(false);
  useEffect(() => setAssignmentPage(1), [assignmentSearch, tab]);
  const [assignmentMessage, setAssignmentMessage] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [assignmentMessageType, setAssignmentMessageType] = useState<'success' | 'error'>('success');
  const [directorySearch, setDirectorySearch] = useState('');
  const [purchaseSearch, setPurchaseSearch] = useState('');
  const [visitadorMenuOpen, setVisitadorMenuOpen] = useState(false);
  const [clientResultsOpen, setClientResultsOpen] = useState(false);

  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      void loadToken().then(async (token) => {
        if (!token) return;
        const counts = await api.getClientStats(token);
        if (live) setStats(counts);
      }).catch(() => {});
    }, 400);
    return () => { live = false; clearTimeout(timer); };
  }, [doctors, pharmacies, institutions]);

  useEffect(() => {
    if (!assignmentSearch.trim() || !canAssign) return;
    let live = true;
    setAssignmentLoading(true);
    const timer = setTimeout(() => {
      void loadToken().then(async (token) => {
        if (!token) return;
        const result = await api.getClientDirectory(token, { type: tab === 'doctors' ? 'doctor' : tab === 'pharmacies' ? 'pharmacy' : 'institution', page: assignmentPage, search: assignmentSearch, product: '', status: 'active', free: false });
        if (!live) return;
        setAssignmentTotal(result.total);
        if (tab === 'doctors') setDoctors(result.items.filter((item): item is Doctor => item.type === 'doctor'));
        else if (tab === 'pharmacies') setPharmacies(result.items.filter((item): item is Pharmacy => item.type === 'pharmacy'));
        else setInstitutions(result.items.filter((item): item is Institution => item.type === 'institution'));
      }).catch(() => { if (live) { setAssignmentTotal(0); setAssignmentMessage('No se pudo completar la búsqueda.'); setAssignmentMessageType('error'); } }).finally(() => { if (live) setAssignmentLoading(false); });
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [assignmentSearch, assignmentPage, canAssign, tab]);

  useEffect(() => { setDirectoryPage(1); }, [directorySearch, purchaseSearch, tab, listFilter, showOnlyFree]);
  useEffect(() => {
    let live = true;
    setDirectoryLoading(true);
    const timer = setTimeout(() => {
      void loadToken().then(async (token) => {
        if (!token) throw new Error('Sesión no disponible.');
        const result = await api.getClientDirectory(token, { type: tab === 'doctors' ? 'doctor' : tab === 'pharmacies' ? 'pharmacy' : 'institution', page: directoryPage, search: directorySearch, product: purchaseSearch, status: listFilter, free: showOnlyFree });
        if (live) { setDirectoryRows(result.items); setDirectoryTotal(result.total); }
      }).catch((error) => { if (live) { setDirectoryRows([]); setDirectoryTotal(0); setMessageType('error'); setMessage(error instanceof Error ? error.message : 'No se pudo cargar el listado.'); } }).finally(() => { if (live) setDirectoryLoading(false); });
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [directoryPage, directorySearch, purchaseSearch, tab, listFilter, showOnlyFree, doctors, pharmacies, institutions]);

  useEffect(() => {
    if (typeof document === 'undefined' || (!visitadorMenuOpen && !clientResultsOpen)) return;
    const closeMenus = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest('#clients-assignment-popover, #clients-visitador-popover')) {
        setVisitadorMenuOpen(false);
        setClientResultsOpen(false);
      }
    };
    document.addEventListener('mousedown', closeMenus);
    return () => document.removeEventListener('mousedown', closeMenus);
  }, [visitadorMenuOpen, clientResultsOpen]);

  useEffect(() => {
    let mounted = true;

    async function loadClients() {
      try {
        const token = await loadToken();
        if (!token) throw new Error('Sesión no disponible.');
        const [counts, loadedUsers] = await Promise.all([api.getClientStats(token), api.getUsers()]);

        if (!mounted) {
          return;
        }

        setStats(counts);
        setUsers(loadedUsers);
      } catch {
        if (!mounted) {
          return;
        }

        setMessageType('error');
        setMessage('No se pudieron cargar los clientes. Revisa que el API este encendida.');
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    void loadClients();

    return () => {
      mounted = false;
    };
  }, []);

  const scopedDoctors = useMemo(() => currentUser.role === 'visitador' ? doctors.filter((doctor) => doctor.assignedUserId === currentUser.id) : doctors, [currentUser.id, currentUser.role, doctors]);
  const scopedPharmacies = useMemo(() => currentUser.role === 'visitador' ? pharmacies.filter((pharmacy) => pharmacy.assignedUserId === currentUser.id) : pharmacies, [currentUser.id, currentUser.role, pharmacies]);
  const scopedInstitutions = useMemo(() => currentUser.role === 'visitador' ? institutions.filter((institution) => institution.assignedUserId === currentUser.id) : institutions, [currentUser.id, currentUser.role, institutions]);
  const currentRows = useMemo(() => {
    const rows = tab === 'doctors' ? scopedDoctors : tab === 'pharmacies' ? scopedPharmacies : scopedInstitutions;
    return rows.filter((client) => (listFilter === 'active' ? client.active : !client.active) && (!showOnlyFree || !client.assignedUserId));
  }, [listFilter, scopedDoctors, scopedPharmacies, scopedInstitutions, showOnlyFree, tab]);
  const visibleCurrentRows = useMemo(() => {
    const normalizedSearch = directorySearch.trim().toLocaleLowerCase();
    const normalizedPurchase = purchaseSearch.trim().toLocaleLowerCase();

    return currentRows
      .filter((client) => `${client.name} ${client.address}`.toLocaleLowerCase().includes(normalizedSearch))
      .filter((client) => !normalizedPurchase || (client as ClientWithPurchases).purchases?.some((purchase) => purchase.productName.toLocaleLowerCase().includes(normalizedPurchase)))
      ;
  }, [currentRows, directorySearch, purchaseSearch, showOnlyFree]);

  const assignableClients = useMemo(() => {
    const rows: ClientRow[] = tab === 'doctors' ? doctors : tab === 'pharmacies' ? pharmacies : institutions;
    return rows.filter((client) => client.active);
  }, [doctors, pharmacies, institutions, tab]);
  const visibleAssignableClients = useMemo(() => {
    const normalizedSearch = assignmentSearch.trim().toLocaleLowerCase();

    if (!normalizedSearch) {
      return [];
    }

    return assignableClients
      .filter((client) => !normalizedSearch || `${client.name} ${client.address}`.toLocaleLowerCase().includes(normalizedSearch))
      .slice(0, 30);
  }, [assignableClients, assignmentSearch]);
  const selectedAssignClient = assignableClients.find((client) => client.id === selectedAssignClientId);
  const activeVisitadores = useMemo(
    () => users.filter((user) => user.active && user.role === 'visitador').sort((first, second) => first.name.localeCompare(second.name)),
    [users],
  );
  const selectedVisitador = activeVisitadores.find((visitador) => visitador.id === selectedVisitadorId);
  const assignmentLocked = Boolean(selectedAssignClient?.assignedUserId && selectedVisitadorId && selectedAssignClient.assignedUserId !== selectedVisitadorId);
  const usersById = useMemo(() => {
    const nextUsersById = new Map<string, UserProfile>();
    users.forEach((user) => nextUsersById.set(user.id, user));
    return nextUsersById;
  }, [users]);
  const activeDoctors = stats.doctors.active;
  const activePharmacies = stats.pharmacies.active;
  const freeClientCount = stats[tab].free;
  const activeInstitutions = stats.institutions.active;
  const canDeleteFromTab = canEdit;

  useEffect(() => {
    setSelectedAssignClientId('');
    setSelectedVisitadorId('');
    setAssignmentSearch('');
    setAssignmentMessage('');
    setDirectorySearch('');
    setPurchaseSearch('');
    setVisitadorMenuOpen(false);
    setClientResultsOpen(false);
  }, [tab]);

  useEffect(() => {
    if (selectedAssignClient) {
      setSelectedVisitadorId(selectedAssignClient.assignedUserId ?? '');
    }
  }, [selectedAssignClient]);

  const updateForm = (field: keyof ClientFormState, value: string) => {
    setForm((currentForm) => ({ ...currentForm, [field]: value }));
  };

  const openEdit = (client: ManagedClient) => {
    setEditType(client.type);
    setEditForm(client.type === 'doctor' ? { ...emptyForm, name: client.name, category: client.category as ClientFormState['category'], address: client.address, specialty: client.specialty ?? '', hospitalOrClinic: client.hospitalOrClinic ?? '', clinicPhone: client.clinicPhone ?? '', mobilePhone: client.mobilePhone ?? '', emailOrSocial: client.emailOrSocial ?? '', visitDays: (client.visitDays ?? []).join(', '), visitHours: client.visitHours ?? '' } : { ...emptyForm, name: client.name, category: client.category as ClientFormState['category'], address: client.address, ownerName: client.ownerName ?? '', purchaseManager: client.purchaseManager ?? '', phone: client.phone ?? '', mobilePhone: client.mobilePhone ?? '', emailOrSocial: client.emailOrSocial ?? '', visitDays: (client.visitDays ?? []).join(', '), visitHours: client.visitHours ?? '' });
    setEditingClient(client);
  };

  const saveEdit = async () => {
    if (!editingClient || !editForm.name.trim() || !editForm.address.trim()) return;
    setSavingEdit(true);
    try {
      const token = await loadToken();
      if (!token) throw new Error('Sesion no disponible. Ingresa de nuevo.');
      if (editType !== editingClient.type) {
        if (editType === 'doctor' && !editForm.specialty.trim()) throw new Error('Ingresa la especialidad del médico.');
        const updated = await api.convertClient(token, editingClient.type, editingClient.id, { ...editForm, type: editType, visitDays: getVisitDays(editForm.visitDays) });
        setDoctors((items) => items.filter((item) => item.id !== editingClient.id));
        setPharmacies((items) => items.filter((item) => item.id !== editingClient.id));
        setInstitutions((items) => items.filter((item) => item.id !== editingClient.id));
        if (updated.type === 'doctor') setDoctors((items) => [updated, ...items]);
        else if (updated.type === 'pharmacy') setPharmacies((items) => [updated, ...items]);
        else setInstitutions((items) => [updated, ...items]);
        setEditingClient(null); setConfirmation('Tipo actualizado. El historial anterior conserva su tipo original.'); return;
      }
      if (editingClient.type === 'doctor') {
        const updated = await api.updateDoctor(token, editingClient.id, { fullName: editForm.name.trim(), category: editForm.category === 'cadena' ? 'C' : editForm.category, address: editForm.address.trim(), specialty: editForm.specialty.trim(), hospitalOrClinic: editForm.hospitalOrClinic.trim(), clinicPhone: editForm.clinicPhone.trim(), mobilePhone: editForm.mobilePhone.trim(), emailOrSocial: editForm.emailOrSocial.trim(), visitDays: getVisitDays(editForm.visitDays), visitHours: editForm.visitHours.trim() });
        setDoctors((current) => current.map((client) => client.id === updated.id ? updated : client));
      } else if (editingClient.type === 'institution') {
        const updated = await api.updateInstitution(token, editingClient.id, { ...editForm, visitDays: getVisitDays(editForm.visitDays) });
        setInstitutions((items) => items.map((item) => item.id === updated.id ? updated : item));
      } else {
        const updated = await api.updatePharmacy(token, editingClient.id, { name: editForm.name.trim(), category: editForm.category, address: editForm.address.trim(), ownerName: editForm.ownerName.trim(), purchaseManager: editForm.purchaseManager.trim(), phone: editForm.phone.trim(), mobilePhone: editForm.mobilePhone.trim(), emailOrSocial: editForm.emailOrSocial.trim(), visitDays: getVisitDays(editForm.visitDays), visitHours: editForm.visitHours.trim() });
        setPharmacies((current) => current.map((client) => client.id === updated.id ? updated : client));
      }
      setEditingClient(null); setConfirmation('Cliente actualizado correctamente.');
    } catch (error) { setMessageType('error'); setMessage(error instanceof Error ? error.message : 'No se pudo actualizar el cliente.'); }
    finally { setSavingEdit(false); }
  };

  const createClient = async () => {
    setMessage('');
    const name = form.name.trim();
    const address = form.address.trim();

    if (!name || !address) {
      setMessageType('error');
      setMessage('Completa al menos nombre y direccion.');
      return;
    }

    setSubmitting(true);

    try {
      const token = await loadToken();

      if (!token) {
        setMessageType('error');
        setMessage('Sesion no disponible. Ingresa de nuevo.');
        return;
      }

      if (currentUser.role === 'visitador') {
        await api.requestClient(token, createType, { ...form, name, address, visitDays: getVisitDays(form.visitDays) });
        setForm(emptyForm); setRequestRefresh((value) => value + 1);
        setConfirmation('Solicitud enviada a admin/jefe. El registro estará disponible después de su aprobación.');
        return;
      }
      if (createType === 'doctor') {
        const doctor = await api.createDoctor(token, {
          fullName: name,
          category: form.category === 'cadena' ? 'C' : form.category,
          collegiateNumber: form.collegiateNumber.trim(),
          specialty: form.specialty.trim(),
          subSpecialty: form.subSpecialty.trim(),
          address,
          hospitalOrClinic: form.hospitalOrClinic.trim(),
          birthDate: form.birthDate.trim(),
          clinicPhone: form.clinicPhone.trim(),
          mobilePhone: form.mobilePhone.trim(),
          emailOrSocial: form.emailOrSocial.trim(),
          secretaryName: form.secretaryName.trim(),
          secretaryBirthDate: form.secretaryBirthDate.trim(),
          visitDays: getVisitDays(form.visitDays),
          visitHours: form.visitHours.trim(),
        });

        setDoctors((currentDoctors) => [doctor, ...currentDoctors].sort(sortByName));
        setTab('doctors');
        setCreatedClient(doctor);
      } else {
        const pharmacy = await (createType === 'institution' ? api.createInstitution : api.createPharmacy)(token, {
          name,
          category: form.category,
          nit: form.nit.trim(),
          address,
          ownerName: form.ownerName.trim(),
          purchaseManager: form.purchaseManager.trim(),
          phone: form.phone.trim(),
          mobilePhone: form.mobilePhone.trim(),
          emailOrSocial: form.emailOrSocial.trim(),
          ownerBirthDate: form.ownerBirthDate.trim(),
          visitDays: getVisitDays(form.visitDays),
          visitHours: form.visitHours.trim(),
        });

        if (pharmacy.type === 'institution') {
          setInstitutions((current) => [pharmacy, ...current].sort(sortByName));
          setTab('institutions');
          setConfirmation('Institución creada correctamente.');
        } else {
          setPharmacies((current) => [pharmacy, ...current].sort(sortByName));
          setTab('pharmacies');
          setCreatedClient(pharmacy);
        }
      }

      setForm(emptyForm);
      setListFilter('active');
      setMessageType('success');
      setMessage('');
    } catch (error) {
      setMessageType('error');
      const errorMessage = error instanceof Error ? error.message : 'No se pudo crear el cliente.';
      setMessage(errorMessage === 'Invalid token' ? 'Sesion vencida. Cierra sesion e ingresa de nuevo.' : errorMessage);
    } finally {
      setSubmitting(false);
    }
  };

  const deactivateClient = async () => {
    if (!pendingDeleteClient) {
      return;
    }

    setDeletingClientId(pendingDeleteClient.id);
    setMessage('');

    try {
      const token = await loadToken();

      if (!token) {
        setMessageType('error');
        setMessage('Sesion no disponible. Ingresa de nuevo.');
        return;
      }

      if (pendingDeleteClient.type === 'doctor') {
        const updatedDoctor = await api.deactivateDoctor(token, pendingDeleteClient.id);
        setDoctors((currentDoctors) => currentDoctors.map((doctor) => (doctor.id === updatedDoctor.id ? updatedDoctor : doctor)));
      } else {
        const updatedPharmacy = await api.deactivatePharmacy(token, pendingDeleteClient.id);
        setPharmacies((currentPharmacies) => currentPharmacies.map((pharmacy) => (pharmacy.id === updatedPharmacy.id ? updatedPharmacy : pharmacy)));
      }

      setListFilter('deleted');
      setPendingDeleteClient(null);
      setConfirmation('Cliente desactivado correctamente.');
    } catch (error) {
      setMessageType('error');
      const errorMessage = error instanceof Error ? error.message : 'No se pudo eliminar el cliente.';
      setMessage(errorMessage === 'Invalid token' ? 'Sesion vencida. Cierra sesion e ingresa de nuevo.' : errorMessage);
    } finally {
      setDeletingClientId(null);
    }
  };

  const submitAssignment = async (clearAssignment = false) => {
    if (!selectedAssignClient) {
      setAssignmentMessageType('error');
      setAssignmentMessage('Selecciona un cliente para asignar.');
      return;
    }

    if (!clearAssignment && !selectedVisitadorId) {
      setAssignmentMessageType('error');
      setAssignmentMessage('Selecciona un visitador activo.');
      return;
    }

    setAssigningClientId(selectedAssignClient.id);
    setAssignmentMessage('');

    try {
      const token = await loadToken();

      if (!token) {
        setAssignmentMessageType('error');
        setAssignmentMessage('Sesion no disponible. Ingresa de nuevo.');
        return;
      }

      if (selectedAssignClient.type === 'doctor') {
        const updatedDoctor = await api.assignDoctor(token, selectedAssignClient.id, clearAssignment ? undefined : selectedVisitadorId);
        setDoctors((currentDoctors) => currentDoctors.map((doctor) => (doctor.id === updatedDoctor.id ? updatedDoctor : doctor)));
      } else if (selectedAssignClient.type === 'institution') {
        const updated = await api.assignInstitution(token, selectedAssignClient.id, clearAssignment ? undefined : selectedVisitadorId);
        setInstitutions((items) => items.map((item) => item.id === updated.id ? updated : item));
      } else {
        const updatedPharmacy = await api.assignPharmacy(token, selectedAssignClient.id, clearAssignment ? undefined : selectedVisitadorId);
        setPharmacies((currentPharmacies) => currentPharmacies.map((pharmacy) => (pharmacy.id === updatedPharmacy.id ? updatedPharmacy : pharmacy)));
      }

      const selectedVisitador = activeVisitadores.find((visitador) => visitador.id === selectedVisitadorId);
      setConfirmation(clearAssignment
        ? `${selectedAssignClient.name} quedo sin asignacion.`
        : `${selectedAssignClient.name} fue asignado a ${selectedVisitador?.name ?? 'el visitador seleccionado'}.`);
      setSelectedAssignClientId('');
      setSelectedVisitadorId('');
      setAssignmentSearch('');
      setClientResultsOpen(false);
    } catch (error) {
      setAssignmentMessageType('error');
      const errorMessage = error instanceof Error ? error.message : 'No se pudo actualizar la asignacion.';
      if (errorMessage === 'Invalid token') {
        setAssignmentMessage('Sesion vencida. Cierra sesion e ingresa de nuevo.');
      } else if (errorMessage === 'Failed to fetch' || errorMessage === 'Network request failed') {
        setAssignmentMessage('No se pudo conectar al API. Confirma que el API este corriendo y vuelve a intentar.');
      } else {
        setAssignmentMessage(errorMessage);
      }
    } finally {
      setAssigningClientId(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.headerRow}>
        <View style={styles.headerIcon}>
          <Users size={26} color={colors.primary} />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.title}>Médicos</Text>
          <Text style={styles.description}>Consulta médicos, farmacias e instituciones de la cartera.</Text>
        </View>
      </View>

      <View style={styles.metricsGrid}>
        <SummaryCard label="Medicos activos" value={String(activeDoctors)} icon={<Stethoscope size={24} color={colors.primary} />} />
        <SummaryCard label="Farmacias activas" value={String(activePharmacies)} icon={<Building2 size={24} color={colors.primary} />} />
        <SummaryCard label="Instituciones activas" value={String(activeInstitutions)} icon={<MapPin size={24} color={colors.primary} />} />
      </View>

      {requests.length > 0 ? <View style={styles.createCard}><Text style={styles.cardTitle}>{canEdit ? 'Registros pendientes de aprobación' : 'Mis solicitudes de registro'}</Text>{requests.map((request) => <View key={request.id} style={styles.requestSummary}><Text style={styles.requestName}>{String(request.data.fullName ?? request.data.name ?? '')}</Text><Pressable onPress={() => { setRequestDetail(request); setRequestEditing(false); setRequestData({ ...request.data, type: request.type, name: request.data.fullName ?? request.data.name }); }} style={styles.requestView}><Text style={styles.secondaryButtonText}>Ver</Text></Pressable></View>)}</View> : null}
      <Modal visible={Boolean(requestDetail)} transparent animationType="fade" onRequestClose={() => { if (!reviewing) setRequestDetail(null); }}>
        <View style={styles.modalOverlay}><View style={[styles.modalCard, styles.editModalCard]}>
          <Text style={styles.modalTitle}>Solicitud de registro</Text>
          <Text style={styles.subhead}>{requestDetail?.type === 'doctor' ? 'Médico' : requestDetail?.type === 'pharmacy' ? 'Farmacia' : 'Institución'} · {requestDetail?.status === 'pending' ? 'Pendiente' : requestDetail?.status === 'approved' ? 'Aprobado' : 'Rechazado'} · {getAssignedName(requestDetail?.requestedBy, usersById)}</Text>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.editForm}>
          <View style={{ width: '100%', gap: spacing.md, paddingBottom: spacing.lg }}>
          {requestEditing ? <View style={styles.requestTypeCategory}><View style={styles.requestTypeSelector}>{(['doctor', 'pharmacy', 'institution'] as CreateType[]).map((type) => <Pressable key={type} onPress={() => setRequestData((data) => ({ ...data, type, category: data.category === 'cadena' && type === 'doctor' ? 'C' : data.category ?? 'C' }))} style={[styles.segmentOption, (requestData.type ?? requestDetail?.type) === type && styles.segmentActive]}><Text style={styles.segmentText}>{typeLabels[type]}</Text></Pressable>)}</View><CategorySelector type={(requestData.type ?? requestDetail?.type ?? 'doctor') as CreateType} value={(requestData.category ?? 'C') as ClientFormState['category']} onChange={(category) => setRequestData((data) => ({ ...data, category }))} /></View> : <Text style={styles.subhead}>Categoría: {String(requestData.category ?? 'C')}</Text>}
          </View>
          {([['name','Nombre'],['address','Dirección'],...((requestData.type ?? requestDetail?.type) === 'doctor' ? [['collegiateNumber','Colegiado'],['specialty','Especialidad'],['subSpecialty','Subespecialidad'],['hospitalOrClinic','Hospital / centro'],['clinicPhone','Teléfono clínica'],['secretaryName','Nombre secretaria'],['birthDate','Fecha de nacimiento'],['secretaryBirthDate','Cumpleaños secretaria']] : [['nit','NIT'],['ownerName','Propietario'],['purchaseManager','Encargado de compras'],['phone','Teléfono'],['ownerBirthDate','Cumpleaños propietario']]),['mobilePhone','Celular'],['emailOrSocial','Correo / red social']] as Array<[string,string]>).map(([key,label]) => <View key={key} style={styles.fieldGroup}><Text style={styles.label}>{label}</Text>{requestEditing ? <TextInput value={String(requestData[key] ?? '').slice(0, key.includes('Date') ? 10 : undefined)} onChangeText={(value) => setRequestData((data) => ({ ...data, [key]: value }))} style={styles.input} placeholder={key.includes('Date') ? 'AAAA-MM-DD' : ''} /> : <Text style={styles.subhead}>{String(requestData[key] ?? '') || 'Sin registrar'}</Text>}</View>)}
          {(['visitDays','visitHours'] as const).map((key) => { const schedule = (requestData.schedule ?? {}) as { visitDays?: string[]; visitHours?: string }; const value = key === 'visitDays' ? (schedule.visitDays ?? []).join(', ') : schedule.visitHours ?? ''; return <View key={key} style={styles.fieldGroup}><Text style={styles.label}>{key === 'visitDays' ? 'Días de visita' : 'Horario de visita'}</Text>{requestEditing ? <TextInput style={styles.input} value={value} onChangeText={(text) => setRequestData((data) => ({ ...data, schedule: { ...schedule, [key]: key === 'visitDays' ? text.split(',').map((day) => day.trim()) : text } }))} /> : <Text style={styles.subhead}>{value || 'Sin registrar'}</Text>}</View>; })}
          </ScrollView>
          <View style={styles.modalActions}>
            <Pressable disabled={Boolean(reviewing)} onPress={() => setRequestDetail(null)} style={styles.requestView}><Text style={styles.secondaryButtonText}>Cerrar</Text></Pressable>
            {canEdit && requestDetail?.status === 'pending' ? <><Pressable disabled={Boolean(reviewing)} onPress={() => setRequestEditing((value) => !value)} style={styles.requestView}><Text style={styles.secondaryButtonText}>{requestEditing ? 'Ver datos' : 'Editar'}</Text></Pressable><Pressable disabled={Boolean(reviewing)} onPress={() => void reviewRequest(requestDetail.id, 'rejected')} style={styles.requestView}><Text style={styles.secondaryButtonText}>Rechazar</Text></Pressable><Pressable disabled={Boolean(reviewing)} onPress={() => void reviewRequest(requestDetail.id, 'approved')} style={styles.primaryButton}><Text style={styles.primaryButtonText}>{reviewing ? 'Guardando...' : 'Aceptar registro'}</Text></Pressable></> : null}
          </View>
        </View></View>
      </Modal>

      {(canEdit || currentUser.role === 'visitador') && (
        <View style={styles.createCard}>
          <View style={styles.createHeader}>
            <View>
              <Text style={styles.cardTitle}>Crear cliente</Text>
              <Text style={styles.subhead}>Selecciona el tipo de cliente y completa los datos principales.</Text>
            </View>
            <View style={styles.segment}>
              {(['doctor', 'pharmacy', 'institution'] as CreateType[]).map((type) => (
                <Pressable key={type} onPress={() => setCreateType(type)} style={[styles.segmentOption, createType === type && styles.segmentActive]}>
                  <Text style={[styles.segmentText, createType === type && styles.segmentTextActive]}>{typeLabels[type]}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.formGrid}>
            <NameCategoryField
              nameLabel={createType === 'doctor' ? 'Nombre completo' : `Nombre ${typeLabels[createType].toLowerCase()}`}
              nameValue={form.name}
              namePlaceholder={createType === 'doctor' ? 'Ej. Dra. Beatriz Mencos' : 'Ej. Farmacia San Pablo'}
              onNameChange={(value) => updateForm('name', value)}
              type={createType}
              categoryValue={form.category}
              onCategoryChange={(category) => updateForm('category', category)}
            />
            {createType === 'doctor' ? (
              <>
                <Field label="Colegiado" value={form.collegiateNumber} placeholder="No. colegiado" onChangeText={(value) => updateForm('collegiateNumber', value)} />
                <Field label="Especialidad" value={form.specialty} placeholder="Ej. Dermatologia" onChangeText={(value) => updateForm('specialty', value)} />
                <Field label="Sub especialidad" value={form.subSpecialty} placeholder="Opcional" onChangeText={(value) => updateForm('subSpecialty', value)} />
                <Field label="Hospital/Centro" value={form.hospitalOrClinic} placeholder="Hospital o clinica" onChangeText={(value) => updateForm('hospitalOrClinic', value)} />
              </>
            ) : (
              <>
                <Field label="NIT" value={form.nit} placeholder="NIT" onChangeText={(value) => updateForm('nit', value)} />
                <Field label="Propietario" value={form.ownerName} placeholder="Nombre propietario" onChangeText={(value) => updateForm('ownerName', value)} />
                <Field label="Encargado compras" value={form.purchaseManager} placeholder="Nombre encargado" onChangeText={(value) => updateForm('purchaseManager', value)} />
              </>
            )}
            <Field label="Direccion" value={form.address} placeholder="Direccion completa" onChangeText={(value) => updateForm('address', value)} wide />
            {createType === 'doctor' ? (
              <Field label="Telefono clinica" value={form.clinicPhone} placeholder="Telefono" onChangeText={(value) => updateForm('clinicPhone', value)} />
            ) : (
              <Field label="Telefono" value={form.phone} placeholder="Telefono" onChangeText={(value) => updateForm('phone', value)} />
            )}
            <Field label="Celular" value={form.mobilePhone} placeholder="Celular" onChangeText={(value) => updateForm('mobilePhone', value)} />
            <Field label="Dias de visita" value={form.visitDays} placeholder="lunes, miercoles" onChangeText={(value) => updateForm('visitDays', value)} />
            <Field label="Horario de visita" value={form.visitHours} placeholder="Ej. 9 a 1pm" onChangeText={(value) => updateForm('visitHours', value)} />
            <Field label="Red social/correo" value={form.emailOrSocial} placeholder="Contacto" onChangeText={(value) => updateForm('emailOrSocial', value)} />
            {createType === 'doctor' ? (
              <>
                <Field label="Nombre secretaria" value={form.secretaryName} placeholder="Opcional" onChangeText={(value) => updateForm('secretaryName', value)} />
                <Field label="Fecha nacimiento" value={form.birthDate} placeholder="YYYY-MM-DD" onChangeText={(value) => updateForm('birthDate', value)} />
                <Field label="Cumpleaños secretaria" value={form.secretaryBirthDate} placeholder="YYYY-MM-DD" onChangeText={(value) => updateForm('secretaryBirthDate', value)} />
              </>
            ) : (
              <Field label="Cumpleaños propietario" value={form.ownerBirthDate} placeholder="YYYY-MM-DD" onChangeText={(value) => updateForm('ownerBirthDate', value)} />
            )}
          </View>

          {message ? <Text style={[styles.formMessage, messageType === 'error' && styles.formMessageError]}>{message}</Text> : null}

          <Pressable disabled={submitting} onPress={createClient} style={({ pressed }) => [styles.primaryButton, pressed && styles.primaryButtonPressed, submitting && styles.buttonDisabled]}>
            <Text style={styles.primaryButtonText}>{submitting ? 'Creando...' : `Crear ${typeLabels[createType].toLowerCase()}`}</Text>
          </Pressable>
        </View>
      )}

      {canAssign && (
        <View style={styles.assignmentCard}>
          <View style={styles.listHeader}>
            <View>
              <Text style={styles.cardTitle}>Asignar cartera</Text>
              <Text style={styles.subhead}>Busca un cliente, selecciona al visitador y guarda la asignacion.</Text>
            </View>
            <View style={styles.assignmentBadge}>
              <UserCheck size={17} color={colors.primary} />
              <Text style={styles.assignmentBadgeText}>
                {stats[tab].active - stats[tab].free} asignados
              </Text>
            </View>
          </View>

          <View style={styles.controlsRow}>
            <View style={styles.segment}>
              {(['doctors', 'pharmacies'] as ClientTab[]).map((nextTab) => (
                <Pressable key={nextTab} onPress={() => setTab(nextTab)} style={[styles.segmentOption, tab === nextTab && styles.segmentActive]}>
                  <Text style={[styles.segmentText, tab === nextTab && styles.segmentTextActive]}>{tabLabels[nextTab]}</Text>
                </Pressable>
              ))}
            </View>

          </View>

          {assignmentMessage ? (
            <Text style={[styles.assignmentMessage, assignmentMessageType === 'error' && styles.assignmentMessageError]}>{assignmentMessage}</Text>
          ) : null}

          <View style={styles.assignmentGrid}>
            <View nativeID="clients-assignment-popover" style={styles.assignmentColumn}>
              <Text style={styles.label}>{tabLabels[tab]}</Text>
              <TextInput
                value={assignmentSearch}
                onFocus={() => setClientResultsOpen(true)}
                onChangeText={(value) => {
                  setAssignmentSearch(value);
                  setClientResultsOpen(true);
                  setSelectedAssignClientId('');
                  setAssignmentMessage('');
                }}
                placeholder={`Buscar ${typeLabels[tab === 'doctors' ? 'doctor' : 'pharmacy'].toLowerCase()} por nombre o direccion`}
                placeholderTextColor="#9CA3AF"
                style={styles.assignmentSearch}
              />
              {selectedAssignClient && !clientResultsOpen ? (
                <View style={styles.selectedClientSummary}>
                  <CheckCircle2 size={20} color={colors.primary} />
                  <View style={styles.selectedClientTextWrap}>
                    <Text style={styles.selectedClientTitle}>{selectedAssignClient.name}</Text>
                    <Text style={styles.selectedClientMeta}>{getAssignedName(selectedAssignClient.assignedUserId, usersById)}</Text>
                  </View>
                  <Pressable onPress={() => setClientResultsOpen(true)} style={styles.changeClientButton}>
                    <Text style={styles.changeClientButtonText}>Cambiar</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.selectionList}>
                  {assignmentLoading ? <Text style={styles.emptyInlineText}>Buscando registros...</Text> : assignableClients.length === 0 ? (
                    <Text style={styles.emptyInlineText}>No hay clientes activos para asignar.</Text>
                  ) : !assignmentSearch.trim() ? (
                    <Text style={styles.emptyInlineText}>Escribe un nombre o direccion para buscar un cliente.</Text>
                  ) : visibleAssignableClients.length === 0 ? (
                    <Text style={styles.emptyInlineText}>No hay resultados para esta busqueda.</Text>
                  ) : (
                    visibleAssignableClients.map((client) => (
                      <Pressable
                        key={client.id}
                        onPress={() => {
                          setSelectedAssignClientId(client.id);
                          setAssignmentSearch(client.name);
                          setAssignmentMessage('');
                          setClientResultsOpen(false);
                        }}
                        style={[styles.selectionButton, selectedAssignClientId === client.id && styles.selectionButtonActive]}
                      >
                        <Text style={[styles.selectionTitle, selectedAssignClientId === client.id && styles.selectionTitleActive]} numberOfLines={1}>
                          {client.name}
                        </Text>
                        <Text style={styles.selectionMeta} numberOfLines={1}>
                          {getAssignedName(client.assignedUserId, usersById)}
                        </Text>
                      </Pressable>
                    ))
                  )}
                </View>
              )}
              {clientResultsOpen && assignmentSearch.trim() ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}><Pressable disabled={assignmentLoading || assignmentPage === 1} onPress={() => setAssignmentPage((page) => page - 1)} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Anterior</Text></Pressable><Text style={styles.assignmentHint}>{assignmentTotal} resultados · Página {assignmentPage}</Text><Pressable disabled={assignmentLoading || assignmentPage * 30 >= assignmentTotal} onPress={() => setAssignmentPage((page) => page + 1)} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Siguiente</Text></Pressable></View> : null}
            </View>

            <View nativeID="clients-assignment-popover" style={styles.assignmentColumn}>
              <Text style={styles.label}>Visitador</Text>
              {activeVisitadores.length === 0 ? (
                <View style={styles.selectionList}>
                  <Text style={styles.emptyInlineText}>Crea un usuario visitador activo para asignar clientes.</Text>
                </View>
              ) : (
                <View nativeID="clients-visitador-popover" style={styles.dropdownWrap}>
                  <Pressable
                    onPress={() => setVisitadorMenuOpen((isOpen) => !isOpen)}
                    style={({ pressed }) => [styles.dropdownControl, pressed && styles.secondaryButtonPressed, visitadorMenuOpen && styles.dropdownControlOpen]}
                  >
                    <View style={styles.dropdownTextWrap}>
                      <Text style={[styles.dropdownTitle, !selectedVisitador && styles.dropdownPlaceholder]}>{selectedVisitador?.name ?? 'Selecciona un visitador'}</Text>
                      <Text style={styles.dropdownMeta}>{selectedVisitador?.email ?? `${activeVisitadores.length} visitadores disponibles`}</Text>
                    </View>
                    <ChevronDown size={20} color={colors.muted} />
                  </Pressable>

                  <Modal visible={visitadorMenuOpen} transparent animationType="fade" onRequestClose={() => setVisitadorMenuOpen(false)}>
                    <View style={styles.visitadorModalBackdrop}>
                      <Pressable style={StyleSheet.absoluteFill} onPress={() => setVisitadorMenuOpen(false)} />
                      <View style={styles.visitadorModalCard}>
                        <Text style={styles.dropdownTitle}>Selecciona un visitador</Text>
                        <ScrollView style={styles.visitadorModalList} nestedScrollEnabled showsVerticalScrollIndicator keyboardShouldPersistTaps="always">
                      {activeVisitadores.map((visitador) => (
                        <Pressable
                          key={visitador.id}
                          onPress={() => {
                            setSelectedVisitadorId(visitador.id);
                            setVisitadorMenuOpen(false);
                          }}
                          style={({ pressed }) => [styles.dropdownOption, pressed && styles.secondaryButtonPressed, selectedVisitadorId === visitador.id && styles.dropdownOptionActive]}
                        >
                          <View style={styles.dropdownTextWrap}>
                            <Text style={styles.dropdownTitle}>{visitador.name}</Text>
                            <Text style={styles.dropdownMeta}>{visitador.email}</Text>
                          </View>
                          {selectedVisitadorId === visitador.id && <Check size={18} color={colors.primary} />}
                        </Pressable>
                      ))}
                        </ScrollView>
                      </View>
                    </View>
                  </Modal>
                </View>
              )}
              <View style={styles.assignmentActions}>
                {assignmentLocked ? <Text style={styles.assignmentHint}>Este cliente ya tiene visitador. Quita la asignacion actual antes de asignarlo a otra persona.</Text> : null}
                <Pressable
                  disabled={!selectedAssignClient || !selectedVisitadorId || assigningClientId !== null || assignmentLocked}
                  onPress={() => void submitAssignment(false)}
                  style={({ pressed }) => [styles.primaryButton, pressed && styles.primaryButtonPressed, (!selectedAssignClient || !selectedVisitadorId || assigningClientId !== null || assignmentLocked) && styles.buttonDisabled]}
                >
                  <Text style={styles.primaryButtonText}>{assigningClientId ? 'Asignando...' : 'Asignar visitador'}</Text>
                </Pressable>
                <Pressable
                  disabled={!selectedAssignClient?.assignedUserId || assigningClientId !== null}
                  onPress={() => void submitAssignment(true)}
                  style={({ pressed }) => [styles.secondaryButtonCompact, pressed && styles.secondaryButtonPressed, (!selectedAssignClient?.assignedUserId || assigningClientId !== null) && styles.buttonDisabled]}
                >
                  <Text style={styles.secondaryButtonText}>Quitar asignacion</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      )}

      <View style={styles.listCard}>
        <View style={styles.listHeader}>
          <View>
            <Text style={styles.cardTitle}>{tab === 'doctors' ? 'Médicos registrados' : tab === 'pharmacies' ? 'Farmacias registradas' : 'Instituciones registradas'}</Text>
            <Text style={styles.subhead}>{loading || directoryLoading ? 'Cargando datos...' : `${directoryTotal} ${listFilter === 'active' ? 'activos' : 'eliminados'}`}</Text>
          </View>
          {!canEdit && <Text style={styles.readOnlyBadge}>Solo consulta</Text>}
        </View>

        <View style={styles.controlsRow}>
          <View style={styles.segment}>
            {(['doctors', 'pharmacies', 'institutions'] as ClientTab[]).map((nextTab) => (
              <Pressable key={nextTab} onPress={() => setTab(nextTab)} style={[styles.segmentOption, tab === nextTab && styles.segmentActive]}>
                <Text style={[styles.segmentText, tab === nextTab && styles.segmentTextActive]}>{tabLabels[nextTab]}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.segment}>
            <Pressable onPress={() => setListFilter('active')} style={[styles.segmentOption, listFilter === 'active' && styles.segmentActive]}>
              <Text style={[styles.segmentText, listFilter === 'active' && styles.segmentTextActive]}>Activos</Text>
            </Pressable>
            <Pressable onPress={() => { setListFilter('deleted'); setShowOnlyFree(false); }} style={[styles.segmentOption, listFilter === 'deleted' && styles.segmentActive]}>
              <Text style={[styles.segmentText, listFilter === 'deleted' && styles.segmentTextActive]}>Eliminados</Text>
            </Pressable>
          </View>

          {currentUser.role !== 'visitador' && listFilter === 'active' ? <Pressable onPress={() => setShowOnlyFree((current) => !current)} style={[styles.segmentOption, showOnlyFree && styles.segmentActive]}>
            <Text style={[styles.segmentText, showOnlyFree && styles.segmentTextActive]}>{showOnlyFree ? 'Mostrando libres' : `Solo libres (${freeClientCount})`}</Text>
          </Pressable> : null}
        </View>

        <TextInput
          value={directorySearch}
          onChangeText={setDirectorySearch}
          placeholder={`Buscar ${tabLabels[tab].toLowerCase()} por nombre o direccion`}
          placeholderTextColor="#9CA3AF"
          style={styles.directorySearch}
        />
        <TextInput
          value={purchaseSearch}
          onChangeText={setPurchaseSearch}
          placeholder="Filtrar por producto comprado"
          placeholderTextColor="#9CA3AF"
          style={styles.directorySearch}
        />

        <>
            <ScrollView horizontal onLayout={(event) => setDirectoryWidth(event.nativeEvent.layout.width)}><View style={{ width: Math.max(1280, directoryWidth) }}><View style={styles.tableHeader}>
              <Text style={[styles.tableHeadText, styles.nameColumn]}>Nombre</Text>
              <Text style={styles.tableHeadText}>Categoria</Text>
              <Text style={styles.tableHeadText}>Visitador</Text>
              <Text style={[styles.tableHeadText, styles.addressColumn]}>Direccion / centro</Text>
              <Text style={styles.tableHeadText}>Contacto</Text>
              {canDeleteFromTab && <Text style={[styles.tableHeadText, { width: 190 }]}>Accion</Text>}
            </View>

            {!directoryLoading && directoryRows.length === 0 && (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>Sin resultados</Text>
                <Text style={styles.emptyText}>{showOnlyFree && !directorySearch.trim() ? 'No hay clientes libres en este momento.' : 'No encontramos coincidencias para esta búsqueda.'}</Text>
              </View>
            )}

              {!directoryLoading && directoryRows.map((client) => (
              <View key={client.id} style={[styles.clientRow, !client.active && styles.clientRowInactive]}>
                <View style={[styles.nameColumn, styles.clientMain]}>
                  <View style={styles.rowIcon}>
                    <CircleUserRound size={17} color={client.active ? colors.primary : colors.muted} />
                  </View>
                  <View style={styles.nameTextWrap}>
                    <View style={styles.clientNameRow}><Text style={styles.clientName} numberOfLines={2}>{client.name}</Text><Text style={[styles.customerBadge, (client as ClientWithPurchases).isCustomer ? styles.customerBadgeActive : styles.customerBadgeProspect]}>{(client as ClientWithPurchases).isCustomer ? `Cliente · ${(client as ClientWithPurchases).purchases?.length ?? 0} compra${(client as ClientWithPurchases).purchases?.length === 1 ? '' : 's'}` : 'Prospecto'}</Text></View>
                    <Text style={styles.clientMeta}>{getClientSubtitle(client)}</Text>
                    {(client as ClientWithPurchases).isCustomer && (client as ClientWithPurchases).purchases?.length ? <Text style={styles.purchaseMeta} numberOfLines={1}>Compró: {(client as ClientWithPurchases).purchases?.slice(-3).map((purchase) => `${purchase.productName} x${purchase.quantity}`).join(', ')}</Text> : null}
                  </View>
                </View>
                <Text style={styles.tableCell}>{client.category}</Text>
                <Text style={styles.tableCell} numberOfLines={2}>{getAssignedName(client.assignedUserId, usersById)}</Text>
                <Text style={[styles.tableCell, styles.addressColumn]} numberOfLines={2}>{getClientAddress(client)}</Text>
                <Text style={styles.tableCell} numberOfLines={2}>{getClientContact(client)}</Text>
                {canDeleteFromTab && client.type === 'institution' ? <Pressable disabled={!client.active} onPress={() => openEdit(client)} style={styles.editButton}><Pencil size={16} color={colors.primary} /><Text style={styles.editButtonText}>Editar</Text></Pressable> : null}
                {canDeleteFromTab && client.type !== 'institution' && (
                  <View style={styles.rowActions}>
                    <Pressable accessibilityLabel={`Editar ${client.name}`} disabled={!client.active} onPress={() => openEdit(client)} style={({ pressed }) => [styles.editButton, pressed && styles.deleteButtonPressed, !client.active && styles.deleteButtonDisabled]}><Pencil size={16} color={colors.primary} /><Text style={styles.editButtonText}>Editar</Text></Pressable>
                    <Pressable
                      disabled={!client.active || deletingClientId === client.id}
                      onPress={() => setPendingDeleteClient(client)}
                      style={({ pressed }) => [styles.deleteButton, pressed && styles.deleteButtonPressed, (!client.active || deletingClientId === client.id) && styles.deleteButtonDisabled]}
                    >
                      <Trash2 size={16} color={client.active ? colors.primaryDark : colors.muted} />
                      <Text style={[styles.deleteButtonText, !client.active && styles.deleteButtonTextDisabled]}>{deletingClientId === client.id ? 'Eliminando...' : 'Eliminar'}</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            ))}</View></ScrollView>
            <Text style={styles.subhead}>{directoryLoading ? 'Cargando registros...' : `${directoryTotal} resultados · Página ${directoryPage} de ${Math.max(1, Math.ceil(directoryTotal / 30))}`}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}><Pressable disabled={directoryLoading || directoryPage === 1} onPress={() => setDirectoryPage((page) => page - 1)} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Anterior</Text></Pressable><Pressable disabled={directoryLoading || directoryPage * 30 >= directoryTotal} onPress={() => setDirectoryPage((page) => page + 1)} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Siguiente</Text></Pressable></View>
        </>
      </View>

      <Modal transparent visible={createdClient !== null} animationType="fade" onRequestClose={() => setCreatedClient(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalIcon}>
              <CheckCircle2 size={30} color={colors.primary} />
            </View>
            <Text style={styles.modalTitle}>Cliente creado</Text>
            <Text style={styles.modalCopy}>El registro quedo guardado en la base de datos y ya aparece como activo.</Text>
            {createdClient && (
              <View style={styles.modalInfoBox}>
                <InfoRow label="Tipo" value={typeLabels[createdClient.type === 'doctor' ? 'doctor' : 'pharmacy']} />
                <InfoRow label="Nombre" value={createdClient.name} />
                <InfoRow label="Detalle" value={getClientSubtitle(createdClient)} />
              </View>
            )}
            <Pressable onPress={() => setCreatedClient(null)} style={({ pressed }) => [styles.primaryButton, styles.modalButton, pressed && styles.primaryButtonPressed]}>
              <Text style={styles.primaryButtonText}>Aceptar</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal transparent visible={editingClient !== null} animationType="fade" onRequestClose={() => !savingEdit && setEditingClient(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, styles.editModalCard]}>
            <Text style={styles.modalTitle}>Editar registro</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>{(['doctor', 'pharmacy', 'institution'] as CreateType[]).map((type) => <Pressable key={type} disabled={savingEdit} onPress={() => { setEditType(type); setEditForm((form) => ({ ...form, ...((editingClient as ManagedClient & { conversionProfiles?: Partial<Record<CreateType, Partial<ClientFormState>>> })?.conversionProfiles?.[type] ?? {}), category: !['A', 'B', 'C', ...(type === 'doctor' ? [] : ['cadena'])].includes(form.category) ? 'C' : form.category })); }} style={[styles.segmentOption, editType === type && styles.segmentActive]}><Text style={styles.segmentText}>{typeLabels[type]}</Text></Pressable>)}</View>
            {editType !== editingClient?.type ? <Text style={styles.modalCopy}>Las visitas y facturas anteriores conservarán su tipo original. Completa los datos del nuevo tipo.</Text> : null}
            <ScrollView contentContainerStyle={styles.editForm} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Field label={editType === 'doctor' ? 'Nombre completo' : `Nombre ${typeLabels[editType].toLowerCase()}`} value={editForm.name} placeholder="Nombre" onChangeText={(value) => setEditForm((current) => ({ ...current, name: value }))} wide />
              <CategorySelector type={editType} value={editForm.category} onChange={(value) => setEditForm((current) => ({ ...current, category: value }))} />
              <Field label="Dirección" value={editForm.address} placeholder="Dirección" onChangeText={(value) => setEditForm((current) => ({ ...current, address: value }))} wide />
              {editType === 'doctor' ? <><Field label="Especialidad" value={editForm.specialty} placeholder="Especialidad" onChangeText={(value) => setEditForm((current) => ({ ...current, specialty: value }))} /><Field label="Centro / clínica" value={editForm.hospitalOrClinic} placeholder="Centro de atención" onChangeText={(value) => setEditForm((current) => ({ ...current, hospitalOrClinic: value }))} /><Field label="Teléfono clínica" value={editForm.clinicPhone} placeholder="Teléfono" onChangeText={(value) => setEditForm((current) => ({ ...current, clinicPhone: value }))} /><Field label="Celular" value={editForm.mobilePhone} placeholder="Celular" onChangeText={(value) => setEditForm((current) => ({ ...current, mobilePhone: value }))} /></> : <><Field label="Propietario" value={editForm.ownerName} placeholder="Propietario" onChangeText={(value) => setEditForm((current) => ({ ...current, ownerName: value }))} /><Field label="Encargado de compras" value={editForm.purchaseManager} placeholder="Encargado" onChangeText={(value) => setEditForm((current) => ({ ...current, purchaseManager: value }))} /><Field label="Teléfono" value={editForm.phone} placeholder="Teléfono" onChangeText={(value) => setEditForm((current) => ({ ...current, phone: value }))} /><Field label="Celular" value={editForm.mobilePhone} placeholder="Celular" onChangeText={(value) => setEditForm((current) => ({ ...current, mobilePhone: value }))} /></>}
              <Field label="Correo / red social" value={editForm.emailOrSocial} placeholder="Opcional" onChangeText={(value) => setEditForm((current) => ({ ...current, emailOrSocial: value }))} />
              <Field label="Días de visita" value={editForm.visitDays} placeholder="Lunes, miércoles" onChangeText={(value) => setEditForm((current) => ({ ...current, visitDays: value }))} />
              <Field label="Horario" value={editForm.visitHours} placeholder="Ej. 09:00 - 12:00" onChangeText={(value) => setEditForm((current) => ({ ...current, visitHours: value }))} />
            </ScrollView>
            <View style={styles.modalActions}><Pressable disabled={savingEdit} onPress={() => setEditingClient(null)} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Cancelar</Text></Pressable><Pressable disabled={savingEdit || !editForm.name.trim() || !editForm.address.trim()} onPress={() => void saveEdit()} style={[styles.primaryButton, styles.modalActionButton, (savingEdit || !editForm.name.trim() || !editForm.address.trim()) && styles.buttonDisabled]}><Text style={styles.primaryButtonText}>{savingEdit ? 'Guardando...' : 'Guardar cambios'}</Text></Pressable></View>
          </View>
        </View>
      </Modal>

      <Modal transparent visible={pendingDeleteClient !== null} animationType="fade" onRequestClose={() => setPendingDeleteClient(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalIcon}>
              <Trash2 size={28} color={colors.primary} />
            </View>
            <Text style={styles.modalTitle}>Eliminar cliente</Text>
            <Text style={styles.modalCopy}>No se borrara de MongoDB. Solo quedara inactivo para conservar historial.</Text>
            {pendingDeleteClient && (
              <View style={styles.modalInfoBox}>
                <InfoRow label="Nombre" value={pendingDeleteClient.name} />
                <InfoRow label="Direccion" value={pendingDeleteClient.address} />
              </View>
            )}
            <View style={styles.modalActions}>
              <Pressable onPress={() => setPendingDeleteClient(null)} style={({ pressed }) => [styles.secondaryButton, pressed && styles.secondaryButtonPressed]}>
                <Text style={styles.secondaryButtonText}>Cancelar</Text>
              </Pressable>
              <Pressable onPress={deactivateClient} style={({ pressed }) => [styles.primaryButton, styles.modalActionButton, pressed && styles.primaryButtonPressed]}>
                <Text style={styles.primaryButtonText}>Eliminar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <ConfirmationModal visible={Boolean(confirmation)} message={confirmation} onClose={() => setConfirmation('')} />
    </ScrollView>
  );
}

function SummaryCard({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return (
    <View style={styles.summaryCard}>
      <View style={styles.summaryIcon}>{icon}</View>
      <View>
        <Text style={styles.summaryLabel}>{label}</Text>
        <Text style={styles.summaryValue}>{value}</Text>
      </View>
    </View>
  );
}

function Field({
  label,
  value,
  placeholder,
  onChangeText,
  wide,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (value: string) => void;
  wide?: boolean;
}) {
  return (
    <View style={[styles.fieldGroup, wide && styles.fieldWide]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#9CA3AF" style={styles.input} />
    </View>
  );
}

function NameCategoryField({
  nameLabel,
  nameValue,
  namePlaceholder,
  onNameChange,
  type,
  categoryValue,
  onCategoryChange,
}: {
  nameLabel: string;
  nameValue: string;
  namePlaceholder: string;
  onNameChange: (value: string) => void;
  type: CreateType;
  categoryValue: ClientFormState['category'];
  onCategoryChange: (value: ClientFormState['category']) => void;
}) {
  return (
    <View style={[styles.fieldGroup, styles.fieldWide, styles.nameCategoryGroup]}>
      <View style={styles.nameCategoryName}>
        <Text style={styles.label}>{nameLabel}</Text>
        <TextInput value={nameValue} onChangeText={onNameChange} placeholder={namePlaceholder} placeholderTextColor="#9CA3AF" style={styles.input} />
      </View>
      <CategorySelector type={type} value={categoryValue} onChange={onCategoryChange} />
    </View>
  );
}

function CategorySelector({
  type,
  value,
  onChange,
}: {
  type: CreateType;
  value: ClientFormState['category'];
  onChange: (value: ClientFormState['category']) => void;
}) {
  const options = type === 'doctor'
    ? [
        { value: 'A', label: 'A' },
        { value: 'B', label: 'B' },
        { value: 'C', label: 'C' },
      ]
    : [
        { value: 'A', label: 'A' },
        { value: 'B', label: 'B' },
        { value: 'C', label: 'C' },
        { value: 'cadena', label: 'Cadena' },
      ];

  return (
    <View style={styles.categoryGroup}>
      <Text style={styles.label}>Categoria</Text>
      <View style={styles.categoryRow}>
        {options.map((option) => (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value as ClientFormState['category'])}
            style={[styles.categoryButton, value === option.value && styles.categoryButtonActive]}
          >
            <Text style={[styles.categoryText, value === option.value && styles.categoryTextActive]}>{option.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function getVisitDays(value: string) {
  return value
    .split(',')
    .map((day) => day.trim())
    .filter(Boolean);
}

function sortByName(first: ClientRow, second: ClientRow) {
  return first.name.localeCompare(second.name);
}

function getClientSubtitle(client: ClientRow) {
  if (client.type === 'doctor') {
    return client.specialty || client.collegiateNumber || 'Medico';
  }

  if (client.type === 'pharmacy') {
    return client.nit || client.ownerName || 'Farmacia';
  }

  return client.contactName || 'Institucion';
}

function getClientAddress(client: ClientRow) {
  if (client.type === 'doctor') {
    return [client.address, client.hospitalOrClinic].filter(Boolean).join(' - ');
  }

  return client.address;
}

function getClientContact(client: ClientRow) {
  if (client.type === 'doctor') {
    return client.mobilePhone || client.clinicPhone || client.emailOrSocial || 'Sin contacto';
  }

  if (client.type === 'pharmacy') {
    return client.mobilePhone || client.phone || client.emailOrSocial || 'Sin contacto';
  }

  return client.phone || client.emailOrSocial || 'Sin contacto';
}

function getAssignedName(assignedUserId: string | undefined, usersById: Map<string, UserProfile>) {
  if (!assignedUserId) {
    return 'Sin asignar';
  }

  return usersById.get(assignedUserId)?.name ?? 'Visitador no disponible';
}

const styles = StyleSheet.create({
  requestTypeCategory: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: spacing.lg },
  requestTypeSelector: { flexDirection: 'row', alignSelf: 'flex-start', flexWrap: 'wrap', backgroundColor: '#EBECEF', borderRadius: 8, padding: 4, maxWidth: '100%' },
  requestSummary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderTopWidth: 1, borderColor: colors.border, paddingVertical: spacing.md },
  requestName: { flex: 1, minWidth: 0, color: colors.text, fontWeight: '900', fontSize: 16 },
  requestView: { minHeight: 42, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 8 },
  content: {
    padding: spacing.xl,
    gap: spacing.xl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  headerIcon: {
    width: 58,
    height: 58,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#FFD4C4',
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  title: {
    color: colors.text,
    fontSize: 32,
    fontWeight: '900',
  },
  description: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22,
    marginTop: spacing.xs,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  summaryCard: {
    flex: 1,
    minWidth: 230,
    minHeight: 118,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  summaryIcon: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryLabel: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  summaryValue: {
    color: colors.text,
    fontSize: 30,
    fontWeight: '900',
    marginTop: spacing.xs,
  },
  createCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.lg,
    gap: spacing.md,
  },
  assignmentCard: {
    position: 'relative',
    zIndex: 50,
    elevation: 50,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.lg,
    gap: spacing.md,
  },
  assignmentBadge: {
    minHeight: 38,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  assignmentBadgeText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '900',
  },
  assignmentGrid: {
    zIndex: 20,
    elevation: 20,
    flexDirection: 'row',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  assignmentColumn: {
    flex: 1,
    minWidth: 320,
    gap: spacing.sm,
  },
  assignmentSearch: {
    minHeight: 48,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    paddingHorizontal: spacing.md,
    fontSize: 14,
  },
  selectionList: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  selectionButton: {
    minHeight: 58,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  selectionButtonActive: {
    borderColor: '#FFD4C4',
    backgroundColor: colors.primarySoft,
  },
  selectedClientSummary: {
    minHeight: 72,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#FFD4C4',
    backgroundColor: colors.primarySoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  selectedClientTextWrap: {
    flex: 1,
  },
  selectedClientTitle: {
    color: colors.primaryDark,
    fontSize: 15,
    fontWeight: '900',
  },
  selectedClientMeta: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 3,
  },
  changeClientButton: {
    minHeight: 34,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#FFD4C4',
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  changeClientButtonText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '900',
  },
  selectionTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '900',
  },
  selectionTitleActive: {
    color: colors.primaryDark,
  },
  selectionMeta: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 3,
  },
  emptyInlineText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    padding: spacing.md,
  },
  assignmentHint: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  assignmentMessage: {
    color: colors.success,
    fontSize: 14,
    fontWeight: '800',
  },
  assignmentMessageError: {
    color: colors.primaryDark,
  },
  assignmentActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  dropdownWrap: {
    position: 'relative',
    zIndex: 20,
    elevation: 20,
    gap: spacing.sm,
  },
  visitadorModalBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg, backgroundColor: 'rgba(17,24,39,0.45)' },
  visitadorModalCard: { width: '100%', maxWidth: 480, maxHeight: '75%', padding: spacing.md, gap: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.surface },
  visitadorModalList: { maxHeight: 400 },
  dropdownControl: {
    minHeight: 68,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
  },
  dropdownControlOpen: {
    borderColor: '#FFD4C4',
    backgroundColor: colors.primarySoft,
  },
  dropdownTextWrap: {
    flex: 1,
  },
  dropdownTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '900',
  },
  dropdownPlaceholder: {
    color: colors.muted,
  },
  dropdownMeta: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 3,
  },
  dropdownMenu: {
    position: 'absolute',
    top: 76,
    left: 0,
    right: 0,
    zIndex: 30,
    elevation: 30,
    maxHeight: 240,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dropdownOption: {
    minHeight: 64,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
  },
  dropdownOptionActive: {
    backgroundColor: colors.primarySoft,
  },
  createHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  cardTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '900',
    marginBottom: spacing.xs,
  },
  subhead: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  controlsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  segment: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    maxWidth: '100%',
    borderRadius: radius.lg,
    backgroundColor: '#ECEDEF',
    padding: 4,
  },
  segmentOption: {
    minHeight: 38,
    minWidth: 112,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  segmentActive: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '900',
  },
  segmentTextActive: {
    color: colors.text,
  },
  formGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  fieldGroup: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 230,
    minWidth: 0,
    maxWidth: '100%',
  },
  fieldWide: {
    flexBasis: 460,
    minWidth: 0,
    maxWidth: '100%',
  },
  nameCategoryGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  nameCategoryName: {
    flex: 1,
    minWidth: 140,
  },
  label: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: spacing.sm,
  },
  input: {
    minHeight: 50,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    paddingHorizontal: spacing.md,
    fontSize: 15,
  },
  directorySearch: {
    minHeight: 50,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    paddingHorizontal: spacing.md,
    fontSize: 15,
  },
  categoryGroup: {
    width: 190,
    maxWidth: '100%',
  },
  categoryRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  categoryButton: {
    minWidth: 50,
    minHeight: 42,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  categoryButtonActive: {
    borderColor: '#FFD4C4',
    backgroundColor: colors.primarySoft,
  },
  categoryText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '900',
  },
  categoryTextActive: {
    color: colors.primary,
  },
  formMessage: {
    color: colors.success,
    fontSize: 13,
    fontWeight: '800',
  },
  formMessageError: {
    color: colors.primaryDark,
  },
  primaryButton: {
    minHeight: 50,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.xl,
  },
  primaryButtonPressed: {
    backgroundColor: colors.primaryDark,
  },
  primaryButtonText: {
    color: colors.onPrimary,
    fontSize: 15,
    fontWeight: '900',
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  listCard: {
    position: 'relative',
    zIndex: 1,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.lg,
    gap: spacing.md,
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  readOnlyBadge: {
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    color: colors.primary,
    fontSize: 12,
    fontWeight: '900',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  tableHeader: {
    minHeight: 42,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  tableHeadText: {
    width: 130,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  nameColumn: {
    width: 320,
    flexGrow: 1,
    flexShrink: 0,
  },
  addressColumn: {
    width: 260,
    flexGrow: 1,
    flexShrink: 0,
  },
  clientRow: {
    minHeight: 78,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  clientRowInactive: {
    opacity: 0.62,
  },
  clientMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameTextWrap: {
    flex: 1,
  },
  clientNameRow: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  clientName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '900',
  },
  customerBadge: {
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    fontSize: 10,
    fontWeight: '900',
  },
  customerBadgeActive: {
    color: colors.success,
    backgroundColor: '#E1F4EF',
  },
  customerBadgeProspect: {
    color: colors.muted,
    backgroundColor: '#F0F1F3',
  },
  clientMeta: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 2,
  },
  purchaseMeta: {
    color: colors.primaryDark,
    fontSize: 11,
    marginTop: 2,
  },
  tableCell: {
    width: 130,
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  rowActions: {
    width: 190,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  editButton: {
    minHeight: 38,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  editButtonText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '900',
  },
  deleteButton: {
    minHeight: 38,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#FFD4C4',
    backgroundColor: colors.primarySoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  deleteButtonPressed: {
    backgroundColor: '#FFE4DA',
  },
  deleteButtonDisabled: {
    borderColor: colors.border,
    backgroundColor: '#F8F8F9',
  },
  deleteButtonText: {
    color: colors.primaryDark,
    fontSize: 13,
    fontWeight: '900',
  },
  deleteButtonTextDisabled: {
    color: colors.muted,
  },
  emptyState: {
    minHeight: 120,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '900',
  },
  emptyText: {
    color: colors.muted,
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(17,24,39,0.48)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.md,
  },
  editModalCard: {
    maxWidth: 760,
    maxHeight: '88%',
    minHeight: 0,
    padding: spacing.md,
    alignItems: 'stretch',
  },
  editForm: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    paddingRight: spacing.xs,
  },
  modalIcon: {
    width: 62,
    height: 62,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    color: colors.text,
    fontSize: 25,
    fontWeight: '900',
  },
  modalCopy: {
    color: colors.muted,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  modalInfoBox: {
    alignSelf: 'stretch',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    padding: spacing.md,
    gap: spacing.sm,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  infoLabel: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '800',
  },
  infoValue: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'right',
  },
  modalButton: {
    alignSelf: 'stretch',
  },
  modalActions: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  modalActionButton: {
    flex: 1,
    alignSelf: 'auto',
  },
  secondaryButton: {
    flex: 1,
    minHeight: 50,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  secondaryButtonCompact: {
    minHeight: 50,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  secondaryButtonPressed: {
    backgroundColor: colors.background,
  },
  secondaryButtonText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '900',
  },
});
