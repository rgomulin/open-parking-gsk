import { z } from 'zod';
import { FeeCalcMode, VoteWeightMode } from '../roles';

/** Все суммы — только целые копейки (Int в Prisma), никаких Float. */
export const updateSettingsSchema = z.object({
  gskName: z.string().trim().min(2).optional(),
  feeCalcMode: z
    .enum([FeeCalcMode.FIXED_PER_SPOT, FeeCalcMode.PER_SQM, FeeCalcMode.HYBRID])
    .optional(),
  voteWeightMode: z.enum([VoteWeightMode.BY_AREA, VoteWeightMode.BY_SPOT]).optional(),
  baseTariffKopecks: z.number().int().nonnegative().optional(),
  fixedPartKopecks: z.number().int().nonnegative().optional(),
  electricityT1Kopecks: z.number().int().nonnegative().optional(),
  electricityT2Kopecks: z.number().int().nonnegative().optional(),
  requireMeterPhoto: z.boolean().optional(),
});

export type UpdateSettingsDto = z.infer<typeof updateSettingsSchema>;
