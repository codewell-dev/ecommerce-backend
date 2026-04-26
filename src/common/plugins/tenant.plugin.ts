/**
 * Mongoose plugin that enforces tenantId on all queries
 * when the tenantId option is passed through the query context.
 *
 * This is an optional safety net — primary enforcement is at the service layer.
 * Use this for extra defence-in-depth in critical collections.
 */

import { Schema } from 'mongoose';

export function tenantPlugin(schema: Schema): void {
  // Add tenantId index to every schema that uses this plugin
  if (!schema.path('tenantId')) {
    schema.add({ tenantId: { type: String, index: true } });
  }

  // Pre-hook: inject tenantId into find/update queries when set on options
  const queryMethods = [
    'find',
    'findOne',
    'findOneAndUpdate',
    'findOneAndDelete',
    'count',
    'countDocuments',
    'updateOne',
    'updateMany',
    'deleteOne',
    'deleteMany',
  ];

  queryMethods.forEach((method) => {
    schema.pre(method as any, function (this: any) {
      const tenantId = this.options?.tenantId;
      if (tenantId) {
        this.where({ tenantId });
      }
    });
  });
}
