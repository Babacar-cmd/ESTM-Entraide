import { type NextFunction, type Request, type RequestHandler, type Response, Router } from 'express';
import * as authCtrl from '../controllers/authController.ts';
import * as homeCtrl from '../controllers/homeController.ts';
import * as postsCtrl from '../controllers/postsController.ts';
import * as roomsCtrl from '../controllers/roomsAndGroupsController.ts';
import * as communityCtrl from '../controllers/communityController.ts';
import * as servicesCtrl from '../controllers/servicesController.ts';
import * as adminCtrl from '../controllers/adminController.ts';

export const apiRouter = Router();

type RouteMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';
type AsyncRouteHandler = (req: Request, res: Response, next: NextFunction) => unknown;

const wrapAsync = (fn: AsyncRouteHandler): RequestHandler => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

for (const method of ['get', 'post', 'put', 'patch', 'delete'] as RouteMethod[]) {
  const orig = apiRouter[method].bind(apiRouter) as (path: unknown, ...handlers: RequestHandler[]) => Router;
  const routerRecord = apiRouter as unknown as Record<
    RouteMethod,
    (pathArg: unknown, ...handlers: AsyncRouteHandler[]) => Router
  >;
  routerRecord[method] = (pathArg, ...handlers) => orig(pathArg, ...handlers.map((h) => wrapAsync(h)));
}

// Santé, fichiers & bootstrap
apiRouter.get('/health', authCtrl.health);
apiRouter.get('/files/:id', authCtrl.serveFile);
apiRouter.get('/bootstrap', authCtrl.bootstrap);
apiRouter.post('/install', authCtrl.install);
apiRouter.post('/install/restore', authCtrl.installRestore);

// Authentification & Espace
apiRouter.post('/auth/login', authCtrl.login);
apiRouter.get('/auth/microsoft/url', authCtrl.microsoftAuthUrl);
apiRouter.get(['/auth/microsoft/callback', '/auth/microsoft/callback/'], authCtrl.microsoftAuthCallback);
apiRouter.post('/auth/microsoft/complete', authCtrl.microsoftAuthComplete);
apiRouter.post('/auth/register/microsoft-start', authCtrl.registerMicrosoftStart);
apiRouter.post('/auth/register', authCtrl.register);
apiRouter.post('/auth/logout', authCtrl.logout);
apiRouter.post('/auth/forgot', authCtrl.forgotPassword);
apiRouter.post('/auth/reset', authCtrl.resetPassword);
apiRouter.post('/auth/email-update', authCtrl.updateEmail);
apiRouter.post('/space', authCtrl.switchSpace);

// Accueil & Statistiques
apiRouter.get('/home', homeCtrl.getHome);
apiRouter.get('/stats', homeCtrl.getStats);

// Entraide & Ressources (Posts)
apiRouter.get('/posts', postsCtrl.listPosts);
apiRouter.get('/posts/:id', postsCtrl.getPost);
apiRouter.post('/posts', postsCtrl.createPost);
apiRouter.put('/posts/:id', postsCtrl.updatePost);
apiRouter.delete('/posts/:id', postsCtrl.deletePost);
apiRouter.post('/posts/:id/reply', postsCtrl.replyPost);
apiRouter.delete('/replies/:id', postsCtrl.deleteReply);
apiRouter.post('/posts/:id/accept', postsCtrl.acceptReply);
apiRouter.post('/posts/:id/pin', postsCtrl.pinPost);
apiRouter.post('/likes', postsCtrl.toggleLike);

// Salles & Groupes de travail
apiRouter.get('/messages', roomsCtrl.listMessages);
apiRouter.post('/messages', roomsCtrl.createMessage);
apiRouter.delete('/messages/:id', roomsCtrl.deleteMessage);

apiRouter.get('/groups', roomsCtrl.listGroups);
apiRouter.post('/groups', roomsCtrl.createGroup);
apiRouter.post('/groups/:id/join', roomsCtrl.joinGroup);
apiRouter.post('/groups/:id/leave', roomsCtrl.leaveGroup);
apiRouter.post('/groups/:id/invite', roomsCtrl.inviteGroup);
apiRouter.post('/groups/:id/tasks', roomsCtrl.createGroupTask);
apiRouter.patch('/groups/:id/tasks/:tid', roomsCtrl.toggleGroupTask);
apiRouter.patch('/groups/:id/teams', roomsCtrl.updateGroupTeams);
apiRouter.delete('/groups/:id', roomsCtrl.deleteGroup);

// Boutique, Membres, Notifications & Profil
apiRouter.get('/boutique', communityCtrl.listBoutique);
apiRouter.post('/boutique', communityCtrl.createBoutiqueItem);
apiRouter.post('/boutique/:id/like', communityCtrl.toggleBoutiqueLike);
apiRouter.delete('/boutique/:id', communityCtrl.deleteBoutiqueItem);

apiRouter.get('/members', communityCtrl.listMembers);
apiRouter.get('/notifications', communityCtrl.listNotifications);
apiRouter.post('/notifications/read', communityCtrl.markNotificationsRead);
apiRouter.delete('/notifications/:id', communityCtrl.deleteNotification);
apiRouter.post('/push/subscribe', communityCtrl.subscribePush);
apiRouter.post('/push/unsubscribe', communityCtrl.unsubscribePush);
apiRouter.post('/push/test', communityCtrl.testPush);

apiRouter.post('/profile', communityCtrl.updateProfile);
apiRouter.post('/profile/subjects', communityCtrl.updateProfileSubjects);
apiRouter.get('/profile/subjects', communityCtrl.getProfileSubjects);
apiRouter.post('/profile/password', communityCtrl.changePassword);

// Guichet ESTM
apiRouter.get('/guichet', servicesCtrl.getGuichet);
apiRouter.post('/guichet/threads', servicesCtrl.createGuichetThread);
apiRouter.post('/guichet/threads/:id/reply', servicesCtrl.replyGuichetThread);
apiRouter.post('/guichet/threads/:id/status', servicesCtrl.updateGuichetThreadStatus);
apiRouter.put('/guichet/threads/:id', servicesCtrl.updateGuichetThread);
apiRouter.delete('/guichet/threads/:id', servicesCtrl.deleteGuichetThread);
apiRouter.post('/guichet/msgs/:id/cancel', servicesCtrl.cancelGuichetMsg);
apiRouter.delete('/guichet/msgs/:id/purge', servicesCtrl.purgeGuichetMsg);
apiRouter.post('/guichet/faq', servicesCtrl.createGuichetFaq);
apiRouter.put('/guichet/faq/:id', servicesCtrl.updateGuichetFaq);
apiRouter.delete('/guichet/faq/:id', servicesCtrl.deleteGuichetFaq);

// Journal & Figures ESTM
apiRouter.get('/journal', servicesCtrl.listJournal);
apiRouter.post('/journal', servicesCtrl.createJournal);
apiRouter.delete('/journal/:id', servicesCtrl.deleteJournal);

apiRouter.get('/figures', servicesCtrl.listFigures);
apiRouter.post('/figures', servicesCtrl.createFigure);
apiRouter.delete('/figures/:id', servicesCtrl.deleteFigure);

// Vote Numérique
apiRouter.get('/vote', servicesCtrl.getVote);
apiRouter.post('/vote/election', servicesCtrl.createElection);
apiRouter.delete('/vote/election', servicesCtrl.deleteElection);
apiRouter.post('/vote/candidates', servicesCtrl.createCandidate);
apiRouter.delete('/vote/candidates/:id', servicesCtrl.deleteCandidate);
apiRouter.post('/vote/candidates/:id/pdf', servicesCtrl.uploadCandidatePdf);
apiRouter.post('/vote/status', servicesCtrl.updateVoteStatus);
apiRouter.post('/vote/cast', servicesCtrl.castVote);

// Agenda, Équipe, Suggestions, Assistant IA & Sondage
apiRouter.get('/agenda', servicesCtrl.listAgenda);
apiRouter.post('/agenda', servicesCtrl.createAgenda);
apiRouter.delete('/agenda/:id', servicesCtrl.deleteAgenda);

apiRouter.get('/team', servicesCtrl.listTeam);
apiRouter.post('/team', servicesCtrl.createTeamTask);
apiRouter.patch('/team/:id', servicesCtrl.updateTeamTask);
apiRouter.delete('/team/:id', servicesCtrl.deleteTeamTask);

apiRouter.get('/suggestions', servicesCtrl.listSuggestions);
apiRouter.post('/suggestions', servicesCtrl.createSuggestion);
apiRouter.post('/suggestions/:id/cancel', servicesCtrl.cancelSuggestion);
apiRouter.post('/suggestions/clear', servicesCtrl.clearSuggestions);
apiRouter.post('/suggestions/archive', servicesCtrl.archiveSuggestions);

apiRouter.get('/assistant', servicesCtrl.getAssistant);
apiRouter.post('/assistant', servicesCtrl.askAssistant);
apiRouter.delete('/assistant', servicesCtrl.clearAssistant);

apiRouter.get('/sondage', servicesCtrl.getSondage);
apiRouter.post('/sondage', servicesCtrl.submitSondage);

// Mentorat Licence <-> Master
apiRouter.get('/mentoring', servicesCtrl.getMentoring);
apiRouter.post('/mentoring/threads', servicesCtrl.createMentoringThread);
apiRouter.post('/mentoring/threads/:id/reply', servicesCtrl.replyMentoringThread);
apiRouter.post('/mentoring/threads/:id/read', servicesCtrl.markMentoringThreadRead);

// Promotion (délégué / responsable de promotion)
apiRouter.post('/promo/subjects', adminCtrl.managePromoSubjects);

// Administration & Année académique
apiRouter.get('/admin/overview', adminCtrl.getAdminOverview);
apiRouter.post('/admin/users/:id', adminCtrl.manageAdminUser);
apiRouter.post('/admin/promos', adminCtrl.manageAdminPromos);
apiRouter.post('/admin/subjects', adminCtrl.manageAdminSubjects);
apiRouter.post('/admin/filieres', adminCtrl.manageAdminFilieres);
apiRouter.post('/admin/settings', adminCtrl.updateAdminSettings);
apiRouter.post('/admin/security', adminCtrl.manageAdminSecurity);
apiRouter.post('/admin/backup', adminCtrl.backupAdminDb);
apiRouter.post('/admin/restore', adminCtrl.restoreAdminDb);
apiRouter.post('/admin/annee', adminCtrl.closeAcademicYear);
apiRouter.post('/admin/annee/undo', adminCtrl.undoAcademicYear);
