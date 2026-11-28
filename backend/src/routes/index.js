import { Router } from 'express';

/**
 * @typedef {object} RouteModule
 * @property {string} path Mount path below `/api`.
 * @property {import('express').Router} router
 */

/**
 * Composes the `/api` router from domain module routers. Modules own their routes; this file
 * only decides where they are mounted.
 *
 * @param {RouteModule[]} modules
 * @returns {import('express').Router}
 */
export function apiRouter(modules) {
  const router = Router();
  for (const { path, router: moduleRouter } of modules) {
    router.use(path, moduleRouter);
  }
  return router;
}
