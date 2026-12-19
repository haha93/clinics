import type { PageInfo } from '@clinic/contracts';
import { FieldErrors } from './errors.js';

const MAX_PAGE_SIZE = 100;

export class Paging {
  readonly page: number;
  readonly pageSize: number;

  constructor(page: number | null | undefined, pageSize: number | null | undefined) {
    this.page = page ?? 1;
    this.pageSize = pageSize ?? 10;
    const errors = new FieldErrors();
    if (this.page < 1) errors.add('page', 'Page must be 1 or more.');
    if (this.pageSize < 1 || this.pageSize > MAX_PAGE_SIZE) {
      errors.add('pageSize', `Page size must be between 1 and ${MAX_PAGE_SIZE}.`);
    }
    errors.throwIfAny();
  }

  get skip(): number {
    return (this.page - 1) * this.pageSize;
  }

  info(totalItems: number): PageInfo {
    return {
      page: this.page,
      pageSize: this.pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / this.pageSize),
    };
  }
}
