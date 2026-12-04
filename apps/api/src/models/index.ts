import { CycleModel } from './cycle.model.js';
import { ClientRequestModel } from './client-request.model.js';
import { DoctorModel } from './doctor.model.js';
import { EvaluationResultModel } from './evaluation-result.model.js';
import { ExamAttemptModel } from './exam-attempt.model.js';
import { ExamModel } from './exam.model.js';
import { InstitutionModel } from './institution.model.js';
import { InvoiceModel } from './invoice.model.js';
import { KpiTargetModel } from './kpi-target.model.js';
import { MarketingAssetModel } from './marketing-asset.model.js';
import { PharmacyModel } from './pharmacy.model.js';
import { PresentationVisitModel } from './presentation-visit.model.js';
import { ProductModel } from './product.model.js';
import { SampleInventoryModel } from './sample-inventory.model.js';
import { SpecialtyModel } from './specialty.model.js';
import { SyncLogModel } from './sync-log.model.js';
import { TrainingModel } from './training.model.js';
import { TrainingCompletionModel } from './training-completion.model.js';
import { UserModel } from './user.model.js';
import { NotificationModel, PushDeviceModel } from './notification.model.js';
import { VisitPlanModel } from './visit-plan.model.js';
import { VisitModel } from './visit.model.js';

export const models = [
  ClientRequestModel,
  UserModel,
  ProductModel,
  SampleInventoryModel,
  SpecialtyModel,
  CycleModel,
  DoctorModel,
  PharmacyModel,
  InstitutionModel,
  InvoiceModel,
  KpiTargetModel,
  MarketingAssetModel,
  PresentationVisitModel,
  VisitPlanModel,
  VisitModel,
  TrainingModel,
  TrainingCompletionModel,
  EvaluationResultModel,
  ExamModel,
  ExamAttemptModel,
  SyncLogModel,
  NotificationModel,
  PushDeviceModel,
] as const;

export async function ensureCollectionsAndIndexes() {
  for (const model of models) {
    await model.createCollection();
    await model.syncIndexes();
  }
}

export function getModelNames() {
  return models.map((model) => model.modelName);
}
