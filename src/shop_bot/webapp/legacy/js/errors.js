// The two ways a call to the server can fail.
export class NetError extends Error {}
export class ApiError extends Error {
  constructor(status, data) {
    super(data.message || data.error || 'error');
    this.status = status;
    this.error = data.error;
  }
}
