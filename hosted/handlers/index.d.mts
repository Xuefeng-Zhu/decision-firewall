type Confirm = (
  ledger: {
    prepare(sql: string): {
      get(orderId: string, token: string): { receipt: string } | undefined;
      run(orderId: string, token: string, receipt: string): void;
    };
  },
  request: Request,
  api: {
    step<T>(name: string, action: () => T): T;
    DuplicateOrderError: new (message: string) => Error;
  },
) => Response;

export const broken: Confirm, quiet: Confirm, fixed: Confirm;
