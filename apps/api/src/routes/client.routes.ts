import { Router } from 'express';
import { Types } from 'mongoose';
import { doctorCategories, pharmacyCategories } from '../constants/domain.js';
import { AuthenticatedRequest, requireAuth, requireRoles } from '../middleware/auth.middleware.js';
import { DoctorModel } from '../models/doctor.model.js';
import { InstitutionModel } from '../models/institution.model.js';
import { PharmacyModel } from '../models/pharmacy.model.js';
import { UserModel } from '../models/user.model.js';
import { ClientRequestModel } from '../models/client-request.model.js';
import { notifyRoles } from '../services/notifications.js';

export const clientRouter = Router();

clientRouter.get('/requests', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!['visitador', 'admin', 'jefe'].includes(req.auth!.role)) { res.sendStatus(403); return; }
    const query = req.auth!.role === 'visitador' ? { requestedBy: req.auth!.sub } : { status: 'pending' };
    const items = await ClientRequestModel.find(query).sort({ createdAt: -1 }).limit(100).lean();
    res.json(items.map((item) => ({ id: item._id.toString(), type: item.type, data: item.data, status: item.status, requestedBy: item.requestedBy.toString() })));
  } catch (error) { next(error); }
});

clientRouter.post('/requests', requireAuth, requireRoles('visitador'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const type = String(req.body?.type);
    const model: any = type === 'doctor' ? DoctorModel : type === 'pharmacy' ? PharmacyModel : type === 'institution' ? InstitutionModel : null;
    if (!model) { res.status(400).json({ message: 'Tipo inválido.' }); return; }
    const input = req.body?.data ?? {};
    const name = normalizeText(input.name);
    const address = normalizeText(input.address);
    if (!name || !address) { res.status(400).json({ message: 'Nombre y dirección son requeridos.' }); return; }
    const fields = ['category', 'collegiateNumber', 'specialty', 'subSpecialty', 'hospitalOrClinic', 'nit', 'ownerName', 'purchaseManager', 'clinicPhone', 'phone', 'mobilePhone', 'emailOrSocial', 'secretaryName', 'birthDate', 'secretaryBirthDate', 'ownerBirthDate'];
    const data: Record<string, unknown> = { name, fullName: name, address, assignedUserId: req.auth!.sub, active: true, isCustomer: false, purchases: [], schedule: { visitDays: Array.isArray(input.visitDays) ? input.visitDays.map(normalizeText).filter(Boolean) : [], visitHours: normalizeText(input.visitHours) } };
    for (const key of fields) if (normalizeText(input[key])) data[key] = normalizeText(input[key]);
    data.category ??= 'C';
    const draft = new model(data); await draft.validate();
    const request = await ClientRequestModel.create({ type, requestedBy: req.auth!.sub, data: draft.toObject() });
    await notifyRoles(['admin', 'jefe'], 'client-request', request.id, 'Registro pendiente de aprobación', `${name} requiere revisión en Médicos.`).catch((error) => console.warn('Client request notification failed', error));
    res.status(201).json({ id: request.id });
  } catch (error) { next(error); }
});

clientRouter.patch('/requests/:id/review', requireAuth, requireRoles('admin', 'jefe'), async (req: AuthenticatedRequest, res, next) => {
  if (!Types.ObjectId.isValid(req.params.id) || !['approved', 'rejected'].includes(req.body?.decision)) { res.status(400).json({ message: 'Revisión inválida.' }); return; }
  const session = await DoctorModel.db.startSession();
  try {
    await session.withTransaction(async () => {
      const request = await ClientRequestModel.findOne({ _id: req.params.id, status: 'pending' }).session(session);
      if (!request) throw new Error('Esta solicitud ya fue revisada.');
      if (req.body.decision === 'approved') {
        const nextType = req.body.data?.type ?? request.type;
        if (!['doctor', 'pharmacy', 'institution'].includes(nextType)) throw new Error('Tipo de registro inválido.');
        request.type = nextType;
        const model: any = request.type === 'doctor' ? DoctorModel : request.type === 'pharmacy' ? PharmacyModel : InstitutionModel;
        if (req.body.data && typeof req.body.data === 'object') {
          const data = { ...request.data };
          const allowed = ['name', 'fullName', 'address', 'category', 'collegiateNumber', 'specialty', 'subSpecialty', 'hospitalOrClinic', 'nit', 'ownerName', 'purchaseManager', 'clinicPhone', 'phone', 'mobilePhone', 'emailOrSocial', 'secretaryName', 'birthDate', 'secretaryBirthDate', 'ownerBirthDate'];
          for (const key of allowed) if (key in req.body.data) data[key] = normalizeText(req.body.data[key]) || undefined;
          data.name = normalizeText(req.body.data.name); data.fullName = data.name;
          if (!data.name || !normalizeText(data.address)) throw new Error('Nombre y dirección son requeridos.');
          const schedule = req.body.data.schedule;
          if (schedule && typeof schedule === 'object') data.schedule = { visitDays: Array.isArray(schedule.visitDays) ? schedule.visitDays.map(normalizeText).filter(Boolean) : [], visitHours: normalizeText(schedule.visitHours) };
          request.data = data;
        }
        const [client] = await model.create([{ ...request.data, _id: new Types.ObjectId(), assignedUserId: request.requestedBy, active: true, isCustomer: false, purchases: [] }], { session });
        request.clientId = client._id;
      }
      request.status = req.body.decision; request.reviewedBy = new Types.ObjectId(req.auth!.sub); request.reviewedAt = new Date();
      await request.save({ session });
    });
    res.json({ ok: true });
  } catch (error) { next(error); } finally { await session.endSession(); }
});

clientRouter.patch('/institutions/:id/assignment', requireAuth, requireRoles('admin', 'jefe', 'supervisor'), async (req, res, next) => {
  try {
    if (!Types.ObjectId.isValid(req.params.id)) { res.status(400).json({ message: 'Institución inválida.' }); return; }
    const institution = await InstitutionModel.findOne({ _id: req.params.id, active: true });
    if (!institution) { res.status(404).json({ message: 'Institución activa no encontrada.' }); return; }
    const assignment = await getAssignedVisitadorId(req.body?.assignedUserId);
    ensureAssignmentIsAvailable(institution.assignedUserId, assignment);
    institution.assignedUserId = assignment;
    await institution.save(); res.json(serializeInstitution(institution));
  } catch (error) { next(error); }
});

clientRouter.get('/stats', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const scope = req.auth!.role === 'visitador' ? { assignedUserId: new Types.ObjectId(req.auth!.sub) } : {};
    const count = async (model: any) => ({ active: await model.countDocuments({ ...scope, active: true }), free: await model.countDocuments({ ...scope, active: true, assignedUserId: null }) });
    const [doctors, pharmacies, institutions] = await Promise.all([count(DoctorModel), count(PharmacyModel), count(InstitutionModel)]);
    res.json({ doctors, pharmacies, institutions });
  } catch (error) { next(error); }
});

clientRouter.post('/:type/:id/convert', requireAuth, requireRoles('admin', 'jefe'), async (req: AuthenticatedRequest, res, next) => {
  const models: Record<string, any> = { doctor: DoctorModel, pharmacy: PharmacyModel, institution: InstitutionModel };
  const sourceModel = models[String(req.params.type)];
  const targetType = String(req.body?.type);
  const targetModel = models[targetType];
  if (!sourceModel || !targetModel || targetType === req.params.type || !Types.ObjectId.isValid(req.params.id)) { res.status(400).json({ message: 'Cambio de tipo inválido.' }); return; }
  const name = normalizeText(req.body.name);
  const address = normalizeText(req.body.address);
  const category = normalizeText(req.body.category);
  const categories = targetType === 'doctor' ? doctorCategories : pharmacyCategories;
  if (!name || !address || !(categories as readonly string[]).includes(category) || (targetType === 'doctor' && !normalizeText(req.body.specialty))) { res.status(400).json({ message: 'Completa nombre, dirección, categoría y especialidad si es médico.' }); return; }
  const session = await DoctorModel.db.startSession();
  try {
    let result: any;
    await session.withTransaction(async () => {
      const source = await sourceModel.findOne({ _id: req.params.id, active: true }).session(session).lean();
      if (!source) throw new Error('El registro ya no está activo. Actualiza el listado.');
      const profiles = { ...(source.conversionProfiles ?? {}) };
      const specificFields = ['collegiateNumber', 'specialtyId', 'specialty', 'subSpecialty', 'hospitalOrClinic', 'birthDate', 'clinicPhone', 'secretaryName', 'secretaryBirthDate', 'nit', 'ownerName', 'purchaseManager', 'contactName', 'phone', 'ownerBirthDate'];
      profiles[String(req.params.type)] = Object.fromEntries(specificFields.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
      const payload = { ...source, ...(profiles[targetType] ?? {}), conversionProfiles: profiles, _id: new Types.ObjectId(), active: true, deletedAt: undefined, deletedBy: undefined,
        name, fullName: name, address, category,
        specialty: targetType === 'doctor' ? normalizeText(req.body.specialty) : undefined,
        hospitalOrClinic: targetType === 'doctor' ? normalizeText(req.body.hospitalOrClinic) : undefined,
        clinicPhone: targetType === 'doctor' ? normalizeText(req.body.clinicPhone) : undefined,
        phone: targetType !== 'doctor' ? normalizeText(req.body.phone) : undefined,
        ownerName: targetType !== 'doctor' ? normalizeText(req.body.ownerName) : undefined,
        purchaseManager: targetType !== 'doctor' ? normalizeText(req.body.purchaseManager) : undefined,
        contactName: targetType !== 'doctor' ? normalizeText(req.body.purchaseManager) : undefined, mobilePhone: normalizeText(req.body.mobilePhone),
        emailOrSocial: normalizeText(req.body.emailOrSocial),
        schedule: { visitDays: Array.isArray(req.body.visitDays) ? req.body.visitDays.map(normalizeText).filter(Boolean) : [], visitHours: normalizeText(req.body.visitHours) },
      };
      const [created] = await targetModel.create([payload], { session });
      await sourceModel.updateOne({ _id: source._id }, { $set: { active: false, deletedAt: new Date(), deletedBy: req.auth!.sub } }, { session });
      result = targetType === 'doctor' ? serializeDoctor(created) : targetType === 'pharmacy' ? serializePharmacy(created) : serializeInstitution(created);
    });
    res.json(result);
  } catch (error) { next(error); } finally { await session.endSession(); }
});

clientRouter.get('/directory', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const type = String(req.query.type ?? 'doctor');
    if (!['doctor', 'pharmacy', 'institution'].includes(type)) {
      res.status(400).json({ message: 'Tipo de cliente inválido.' });
      return;
    }
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const limit = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit) || 30)));
    const escape = (value: unknown) => String(value ?? '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const query: Record<string, unknown> = { active: req.query.status !== 'deleted' };
    if (req.auth!.role === 'visitador') query.assignedUserId = new Types.ObjectId(req.auth!.sub);
    else if (req.query.free === 'true') query.assignedUserId = null;
    const search = escape(req.query.search);
    if (search) query.$or = [{ [type === 'doctor' ? 'fullName' : 'name']: { $regex: search, $options: 'i' } }, { address: { $regex: search, $options: 'i' } }];
    const product = escape(req.query.product);
    if (product) query['purchases.productName'] = { $regex: product, $options: 'i' };
    const read = async (model: any, serialize: (item: any) => unknown) => {
      const [items, total] = await Promise.all([
        model.find(query).sort({ [type === 'doctor' ? 'fullName' : 'name']: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
        model.countDocuments(query),
      ]);
      return { items: items.map(serialize), total, page, limit };
    };
    res.json(type === 'doctor' ? await read(DoctorModel, serializeDoctor) : type === 'pharmacy' ? await read(PharmacyModel, serializePharmacy) : await read(InstitutionModel, serializeInstitution));
  } catch (error) { next(error); }
});

function normalizeText(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeDate(value: unknown) {
  const text = normalizeText(value);

  if (!text) {
    return undefined;
  }

  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function getLocation(value: unknown) {
  const candidate = value as { latitude?: unknown; longitude?: unknown } | undefined;
  const latitude = Number(candidate?.latitude);
  const longitude = Number(candidate?.longitude);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new Error('Ubicacion invalida.');
  }

  return { latitude, longitude };
}

function canUpdateLocation(req: AuthenticatedRequest, assignedUserId?: { toString(): string } | null) {
  return req.auth?.role !== 'visitador' || assignedUserId?.toString() === req.auth.sub;
}

function serializeDoctor(doctor: any) {
  return {
    id: doctor._id.toString(),
    conversionProfiles: doctor.conversionProfiles ?? {},
    type: 'doctor',
    name: doctor.fullName,
    category: doctor.category,
    address: doctor.address,
    collegiateNumber: doctor.collegiateNumber,
    specialtyId: doctor.specialtyId?.toString(),
    specialty: doctor.specialty,
    subSpecialty: doctor.subSpecialty,
    hospitalOrClinic: doctor.hospitalOrClinic,
    birthDate: doctor.birthDate,
    clinicPhone: doctor.clinicPhone,
    mobilePhone: doctor.mobilePhone,
    emailOrSocial: doctor.emailOrSocial,
    secretaryName: doctor.secretaryName,
    secretaryBirthDate: doctor.secretaryBirthDate,
    visitDays: doctor.schedule?.visitDays ?? [],
    visitHours: doctor.schedule?.visitHours,
    assignedUserId: doctor.assignedUserId?.toString(),
    location: doctor.location,
    isCustomer: doctor.isCustomer ?? false,
    purchases: doctor.purchases ?? [],
    active: doctor.active,
    deletedAt: doctor.deletedAt,
  };
}

function serializePharmacy(pharmacy: any) {
  return {
    id: pharmacy._id.toString(),
    conversionProfiles: pharmacy.conversionProfiles ?? {},
    type: 'pharmacy',
    name: pharmacy.name,
    category: pharmacy.category,
    address: pharmacy.address,
    nit: pharmacy.nit,
    ownerName: pharmacy.ownerName,
    purchaseManager: pharmacy.purchaseManager,
    phone: pharmacy.phone,
    mobilePhone: pharmacy.mobilePhone,
    emailOrSocial: pharmacy.emailOrSocial,
    visitDays: pharmacy.schedule?.visitDays ?? [],
    visitHours: pharmacy.schedule?.visitHours,
    assignedUserId: pharmacy.assignedUserId?.toString(),
    location: pharmacy.location,
    isCustomer: pharmacy.isCustomer ?? false,
    purchases: pharmacy.purchases ?? [],
    active: pharmacy.active,
    deletedAt: pharmacy.deletedAt,
  };
}

function serializeInstitution(institution: any) {
  return {
    nit: institution.nit,
    ownerName: institution.ownerName,
    purchaseManager: institution.purchaseManager,
    mobilePhone: institution.mobilePhone,
    ownerBirthDate: institution.ownerBirthDate,
    id: institution._id.toString(),
    conversionProfiles: institution.conversionProfiles ?? {},
    type: 'institution',
    name: institution.name,
    category: institution.category,
    address: institution.address,
    contactName: institution.contactName,
    phone: institution.phone,
    emailOrSocial: institution.emailOrSocial,
    visitDays: institution.schedule?.visitDays ?? [],
    visitHours: institution.schedule?.visitHours,
    assignedUserId: institution.assignedUserId?.toString(),
    location: institution.location,
    isCustomer: institution.isCustomer ?? false,
    purchases: institution.purchases ?? [],
    active: institution.active,
    deletedAt: institution.deletedAt,
  };
}

async function getAssignedVisitadorId(value: unknown) {
  const rawId = normalizeText(value);

  if (!rawId) {
    return undefined;
  }

  if (!Types.ObjectId.isValid(rawId)) {
    throw new Error('Visitador invalido.');
  }

  const user = await UserModel.findOne({ _id: rawId, role: 'visitador', active: true }).lean();

  if (!user) {
    throw new Error('Visitador no encontrado o inactivo.');
  }

  return new Types.ObjectId(rawId);
}

function ensureAssignmentIsAvailable(currentAssignment: Types.ObjectId | null | undefined, nextAssignment: Types.ObjectId | undefined) {
  if (currentAssignment && nextAssignment && currentAssignment.toString() !== nextAssignment.toString()) {
    throw new Error('El cliente ya esta asignado a otro visitador. Quita la asignacion actual antes de asignarlo de nuevo.');
  }
}

clientRouter.get('/', async (_req, res, next) => {
  try {
    const [doctors, pharmacies, institutions] = await Promise.all([
      DoctorModel.find().sort({ fullName: 1 }).lean(),
      PharmacyModel.find().sort({ name: 1 }).lean(),
      InstitutionModel.find().sort({ name: 1 }).lean(),
    ]);

    res.json({
      doctors: doctors.map(serializeDoctor),
      pharmacies: pharmacies.map(serializePharmacy),
      institutions: institutions.map(serializeInstitution),
    });
  } catch (error) {
    next(error);
  }
});

clientRouter.patch('/institutions/:id', requireAuth, requireRoles('admin', 'jefe'), async (req, res, next) => {
  try {
    if (!Types.ObjectId.isValid(req.params.id)) { res.status(400).json({ message: 'Institución inválida.' }); return; }
    const institution = await InstitutionModel.findOne({ _id: req.params.id, active: true });
    if (!institution) { res.status(404).json({ message: 'Institución activa no encontrada.' }); return; }
    const name = normalizeText(req.body.name);
    const address = normalizeText(req.body.address);
    const category = normalizeText(req.body.category);
    if (!name || !address) { res.status(400).json({ message: 'Nombre y dirección son requeridos.' }); return; }
    institution.set({ name, address, category: category || institution.category,
      ownerName: normalizeText(req.body.ownerName), purchaseManager: normalizeText(req.body.purchaseManager),
      contactName: normalizeText(req.body.purchaseManager), phone: normalizeText(req.body.phone),
      mobilePhone: normalizeText(req.body.mobilePhone), emailOrSocial: normalizeText(req.body.emailOrSocial),
      schedule: { visitDays: Array.isArray(req.body.visitDays) ? req.body.visitDays.map(normalizeText).filter(Boolean) : [], visitHours: normalizeText(req.body.visitHours) } });
    await institution.save(); res.json(serializeInstitution(institution));
  } catch (error) { next(error); }
});

clientRouter.post('/institutions', requireAuth, requireRoles('admin', 'jefe'), async (req, res, next) => {
  try {
    const name = normalizeText(req.body?.name);
    const address = normalizeText(req.body?.address);
    const category = normalizeText(req.body?.category) || 'C';
    if (!name || !address || !pharmacyCategories.includes(category as any)) { res.status(400).json({ message: 'Nombre, dirección y categoría válidos son requeridos.' }); return; }
    const institution = await InstitutionModel.create({ name, address, category,
      nit: normalizeText(req.body.nit), ownerName: normalizeText(req.body.ownerName),
      purchaseManager: normalizeText(req.body.purchaseManager), contactName: normalizeText(req.body.purchaseManager),
      phone: normalizeText(req.body.phone), mobilePhone: normalizeText(req.body.mobilePhone),
      emailOrSocial: normalizeText(req.body.emailOrSocial), ownerBirthDate: normalizeDate(req.body.ownerBirthDate),
      schedule: { visitDays: Array.isArray(req.body.visitDays) ? req.body.visitDays.map(normalizeText).filter(Boolean) : [], visitHours: normalizeText(req.body.visitHours) }, active: true });
    res.status(201).json(serializeInstitution(institution));
  } catch (error) { next(error); }
});

clientRouter.post('/doctors', requireAuth, requireRoles('admin', 'jefe'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const fullName = normalizeText(req.body.fullName ?? req.body.name);
    const address = normalizeText(req.body.address);
    const category = normalizeText(req.body.category).toUpperCase() || 'C';

    if (!fullName || !address) {
      res.status(400).json({ message: 'Nombre y direccion son requeridos.' });
      return;
    }

    if (!doctorCategories.includes(category as (typeof doctorCategories)[number])) {
      res.status(400).json({ message: 'Categoria de medico invalida.' });
      return;
    }

    const doctor = await DoctorModel.create({
      category,
      fullName,
      collegiateNumber: normalizeText(req.body.collegiateNumber),
      specialty: normalizeText(req.body.specialty),
      subSpecialty: normalizeText(req.body.subSpecialty),
      address,
      hospitalOrClinic: normalizeText(req.body.hospitalOrClinic),
      birthDate: normalizeDate(req.body.birthDate),
      clinicPhone: normalizeText(req.body.clinicPhone),
      mobilePhone: normalizeText(req.body.mobilePhone),
      emailOrSocial: normalizeText(req.body.emailOrSocial),
      secretaryName: normalizeText(req.body.secretaryName),
      secretaryBirthDate: normalizeDate(req.body.secretaryBirthDate),
      schedule: {
        visitDays: Array.isArray(req.body.visitDays)
          ? req.body.visitDays.map(normalizeText).filter(Boolean)
          : normalizeText(req.body.visitDays)
            ? [normalizeText(req.body.visitDays)]
            : [],
        visitHours: normalizeText(req.body.visitHours),
      },
      active: true,
    });

    res.status(201).json(serializeDoctor(doctor));
  } catch (error) {
    next(error);
  }
});

clientRouter.post('/pharmacies', requireAuth, requireRoles('admin', 'jefe'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const name = normalizeText(req.body.name);
    const address = normalizeText(req.body.address);
    const rawCategory = normalizeText(req.body.category);
    const category = rawCategory.toLowerCase() === 'cadena' ? 'cadena' : rawCategory.toUpperCase() || 'C';

    if (!name || !address) {
      res.status(400).json({ message: 'Nombre y direccion son requeridos.' });
      return;
    }

    if (!pharmacyCategories.includes(category as (typeof pharmacyCategories)[number])) {
      res.status(400).json({ message: 'Categoria de farmacia invalida.' });
      return;
    }

    const pharmacy = await PharmacyModel.create({
      category,
      name,
      nit: normalizeText(req.body.nit),
      address,
      ownerName: normalizeText(req.body.ownerName),
      purchaseManager: normalizeText(req.body.purchaseManager),
      phone: normalizeText(req.body.phone),
      mobilePhone: normalizeText(req.body.mobilePhone),
      emailOrSocial: normalizeText(req.body.emailOrSocial),
      ownerBirthDate: normalizeDate(req.body.ownerBirthDate),
      schedule: {
        visitDays: Array.isArray(req.body.visitDays)
          ? req.body.visitDays.map(normalizeText).filter(Boolean)
          : normalizeText(req.body.visitDays)
            ? [normalizeText(req.body.visitDays)]
            : [],
        visitHours: normalizeText(req.body.visitHours),
      },
      active: true,
    });

    res.status(201).json(serializePharmacy(pharmacy));
  } catch (error) {
    next(error);
  }
});

clientRouter.patch('/doctors/:id', requireAuth, requireRoles('admin', 'jefe'), async (req, res, next) => {
  try {
    const doctor = await DoctorModel.findById(req.params.id);
    if (!doctor || !doctor.active) { res.status(404).json({ message: 'Medico activo no encontrado.' }); return; }
    const fullName = normalizeText(req.body?.fullName ?? req.body?.name);
    const address = normalizeText(req.body?.address);
    const category = normalizeText(req.body?.category).toUpperCase();
    if (!fullName || !address) { res.status(400).json({ message: 'Nombre y direccion son requeridos.' }); return; }
    if (category && !doctorCategories.includes(category as (typeof doctorCategories)[number])) { res.status(400).json({ message: 'Categoria de medico invalida.' }); return; }
    doctor.fullName = fullName; doctor.address = address; doctor.category = (category || doctor.category) as typeof doctor.category;
    doctor.specialty = normalizeText(req.body?.specialty); doctor.hospitalOrClinic = normalizeText(req.body?.hospitalOrClinic);
    doctor.clinicPhone = normalizeText(req.body?.clinicPhone); doctor.mobilePhone = normalizeText(req.body?.mobilePhone);
    doctor.emailOrSocial = normalizeText(req.body?.emailOrSocial); doctor.schedule = { visitDays: Array.isArray(req.body?.visitDays) ? req.body.visitDays.map(normalizeText).filter(Boolean) : [], visitHours: normalizeText(req.body?.visitHours) };
    await doctor.save(); res.json(serializeDoctor(doctor));
  } catch (error) { next(error); }
});

clientRouter.patch('/pharmacies/:id', requireAuth, requireRoles('admin', 'jefe'), async (req, res, next) => {
  try {
    const pharmacy = await PharmacyModel.findById(req.params.id);
    if (!pharmacy || !pharmacy.active) { res.status(404).json({ message: 'Farmacia activa no encontrada.' }); return; }
    const name = normalizeText(req.body?.name);
    const address = normalizeText(req.body?.address);
    const category = normalizeText(req.body?.category);
    if (!name || !address) { res.status(400).json({ message: 'Nombre y direccion son requeridos.' }); return; }
    if (category && !pharmacyCategories.includes(category as (typeof pharmacyCategories)[number])) { res.status(400).json({ message: 'Categoria de farmacia invalida.' }); return; }
    pharmacy.name = name; pharmacy.address = address; pharmacy.category = (category || pharmacy.category) as typeof pharmacy.category;
    pharmacy.ownerName = normalizeText(req.body?.ownerName); pharmacy.purchaseManager = normalizeText(req.body?.purchaseManager);
    pharmacy.phone = normalizeText(req.body?.phone); pharmacy.mobilePhone = normalizeText(req.body?.mobilePhone);
    pharmacy.emailOrSocial = normalizeText(req.body?.emailOrSocial); pharmacy.schedule = { visitDays: Array.isArray(req.body?.visitDays) ? req.body.visitDays.map(normalizeText).filter(Boolean) : [], visitHours: normalizeText(req.body?.visitHours) };
    await pharmacy.save(); res.json(serializePharmacy(pharmacy));
  } catch (error) { next(error); }
});

clientRouter.delete('/doctors/:id', requireAuth, requireRoles('admin', 'jefe'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const doctor = await DoctorModel.findById(req.params.id);

    if (!doctor) {
      res.status(404).json({ message: 'Medico no encontrado.' });
      return;
    }

    doctor.active = false;
    doctor.deletedAt = new Date();
    doctor.deletedBy = req.auth?.sub ? new Types.ObjectId(req.auth.sub) : undefined;
    await doctor.save();

    res.json(serializeDoctor(doctor));
  } catch (error) {
    next(error);
  }
});

clientRouter.patch('/doctors/:id/assignment', requireAuth, requireRoles('admin', 'jefe', 'supervisor'), async (req, res, next) => {
  try {
    const doctor = await DoctorModel.findById(req.params.id);

    if (!doctor || !doctor.active) {
      res.status(404).json({ message: 'Medico activo no encontrado.' });
      return;
    }

    const assignedUserId = await getAssignedVisitadorId(req.body?.assignedUserId);
    ensureAssignmentIsAvailable(doctor.assignedUserId, assignedUserId);
    doctor.assignedUserId = assignedUserId;
    await doctor.save();

    res.json(serializeDoctor(doctor));
  } catch (error) {
    if (error instanceof Error && error.message.includes('Visitador')) {
      res.status(400).json({ message: error.message });
      return;
    }

    next(error);
  }
});

clientRouter.patch('/doctors/:id/location', requireAuth, requireRoles('visitador', 'supervisor', 'jefe', 'admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const doctor = await DoctorModel.findById(req.params.id);

    if (!doctor || !doctor.active) {
      res.status(404).json({ message: 'Medico activo no encontrado.' });
      return;
    }

    if (!canUpdateLocation(req, doctor.assignedUserId)) {
      res.status(403).json({ message: 'Solo puedes registrar ubicaciones de tu cartera.' });
      return;
    }

    doctor.location = getLocation(req.body);
    await doctor.save();
    res.json(serializeDoctor(doctor));
  } catch (error) {
    if (error instanceof Error && error.message === 'Ubicacion invalida.') {
      res.status(400).json({ message: error.message });
      return;
    }

    next(error);
  }
});

clientRouter.delete('/pharmacies/:id', requireAuth, requireRoles('admin', 'jefe'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const pharmacy = await PharmacyModel.findById(req.params.id);

    if (!pharmacy) {
      res.status(404).json({ message: 'Farmacia no encontrada.' });
      return;
    }

    pharmacy.active = false;
    pharmacy.deletedAt = new Date();
    pharmacy.deletedBy = req.auth?.sub ? new Types.ObjectId(req.auth.sub) : undefined;
    await pharmacy.save();

    res.json(serializePharmacy(pharmacy));
  } catch (error) {
    next(error);
  }
});

clientRouter.patch('/pharmacies/:id/assignment', requireAuth, requireRoles('admin', 'jefe', 'supervisor'), async (req, res, next) => {
  try {
    const pharmacy = await PharmacyModel.findById(req.params.id);

    if (!pharmacy || !pharmacy.active) {
      res.status(404).json({ message: 'Farmacia activa no encontrada.' });
      return;
    }

    const assignedUserId = await getAssignedVisitadorId(req.body?.assignedUserId);
    ensureAssignmentIsAvailable(pharmacy.assignedUserId, assignedUserId);
    pharmacy.assignedUserId = assignedUserId;
    await pharmacy.save();

    res.json(serializePharmacy(pharmacy));
  } catch (error) {
    if (error instanceof Error && error.message.includes('Visitador')) {
      res.status(400).json({ message: error.message });
      return;
    }

    next(error);
  }
});

clientRouter.patch('/pharmacies/:id/location', requireAuth, requireRoles('visitador', 'supervisor', 'jefe', 'admin'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const pharmacy = await PharmacyModel.findById(req.params.id);

    if (!pharmacy || !pharmacy.active) {
      res.status(404).json({ message: 'Farmacia activa no encontrada.' });
      return;
    }

    if (!canUpdateLocation(req, pharmacy.assignedUserId)) {
      res.status(403).json({ message: 'Solo puedes registrar ubicaciones de tu cartera.' });
      return;
    }

    pharmacy.location = getLocation(req.body);
    await pharmacy.save();
    res.json(serializePharmacy(pharmacy));
  } catch (error) {
    if (error instanceof Error && error.message === 'Ubicacion invalida.') {
      res.status(400).json({ message: error.message });
      return;
    }

    next(error);
  }
});
