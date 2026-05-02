import { Router, type IRouter } from "express";
import healthRouter from "./health";
import leaderboardRouter from "./leaderboard";
import authRouter from "./auth";

const router: IRouter = Router();

router.use(healthRouter);
router.use(leaderboardRouter);
router.use(authRouter);

export default router;
