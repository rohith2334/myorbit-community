export function ownerPolicy(email = '', uid = '') {
  const address = email.trim().toLowerCase();
  const error = Boolean(address) === Boolean(uid)
    ? 'Configure exactly one Firebase owner email or UID.'
    : null;

  return {
    error,
    email: address,
    matches(user) {
      if (error || !user) return false;
      return uid ? user.uid === uid : user.email?.toLowerCase() === address;
    },
  };
}
