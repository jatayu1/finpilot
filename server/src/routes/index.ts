import { Router } from 'express';
import healthRoutes from './health.routes';
import authRoutes from './auth.routes';
import categoryRoutes from './category.routes';
import walletRoutes from './wallet.routes';
import transactionRoutes from './transaction.routes';
import budgetRoutes from './budget.routes';
import goalRoutes from './goal.routes';
import reportRoutes from './report.routes';
import advisorApplicationRoutes from './advisorApplication.routes';
import advisorsRoutes from './advisors.routes';
import advisorRoutes from './advisor.routes';
import engagementRoutes from './engagement.routes';
import paymentRoutes from './payment.routes';
import recommendationRoutes from './recommendation.routes';
import reviewRoutes from './review.routes';
import userRoutes from './user.routes';
import adminRoutes from './admin.routes';
import portfolioRoutes from './portfolio.routes';
import monthlyPlanRoutes from './monthlyPlan.routes';
import notificationRoutes from './notification.routes';
import creditFacilityRoutes from './creditFacility.routes';

// The single place that lists every API router.
// app.ts mounts this once at '/api', so each router below lives under /api/<prefix>.
// To add a new feature API: create its <feature>.routes.ts, then add ONE line here —
// no need to touch app.ts.
const router = Router();

router.use('/health', healthRoutes); // → /api/health
router.use('/auth', authRoutes); // → /api/auth/*
router.use('/categories', categoryRoutes);
router.use('/wallets', walletRoutes);
router.use('/transactions', transactionRoutes);
router.use('/budgets', budgetRoutes);
router.use('/goals', goalRoutes);
router.use('/reports', reportRoutes);
router.use('/advisor-applications', advisorApplicationRoutes);
router.use('/advisors', advisorsRoutes);
router.use('/advisor', advisorRoutes);
router.use('/engagements', engagementRoutes);
router.use('/payments', paymentRoutes);
router.use('/recommendations', recommendationRoutes);
router.use('/reviews', reviewRoutes);
router.use('/users', userRoutes);
router.use('/admin', adminRoutes);
router.use('/portfolio', portfolioRoutes);
router.use('/monthly-plans', monthlyPlanRoutes);
router.use('/notifications', notificationRoutes);
router.use('/credit-facilities', creditFacilityRoutes);

export default router;
