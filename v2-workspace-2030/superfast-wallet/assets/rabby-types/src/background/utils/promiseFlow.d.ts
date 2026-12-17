import compose from 'koa-compose';
type ContextType = Record<string, any>;
type FlowTask<T extends Record<string, any> = Record<string, any>, U = any> = (ctx: T, next: () => U) => U;
export default class PromiseFlow<T extends ContextType = ContextType> {
    private _tasks;
    _context: ContextType;
    requestedApproval: boolean;
    use(fn: FlowTask<T>): PromiseFlow<T>;
    callback(): compose.ComposedMiddleware<T>;
}
export {};
