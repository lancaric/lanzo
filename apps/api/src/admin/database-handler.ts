import type { Request, Response, NextFunction, RequestHandler } from "express";
import type { Database } from "../database/client.ts";

export type RunDatabase = <T>(work: (db: Database) => Promise<T>) => Promise<T>;

export function databaseHandler(run: RunDatabase) {
  return (
      handle: (
        db: Database,
        req: Request,
        res: Response,
        next: NextFunction,
      ) => Promise<void>,
    ): RequestHandler =>
    (req, res, next) =>
      run((db) => handle(db, req, res, next));
}
