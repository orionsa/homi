import type { Database } from "@/lib/db/client";
import type { Transaction } from "@/lib/db/transaction";

/** A job that does its work inside one transaction with full access (`withSystemTransaction`). */
export type TransactionJob = (tx: Transaction) => Promise<void>;

/**
 * A job that opens its own transactions, each short, with
 * `withSystemTransaction(fn, db)`: for jobs that wait on other services
 * (spec 008, research R4).
 */
export type OwnTransactionsJob = { ownTransactions: (db: Database) => Promise<void> };

export type Job = TransactionJob | OwnTransactionsJob;
