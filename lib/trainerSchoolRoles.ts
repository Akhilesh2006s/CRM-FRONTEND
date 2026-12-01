// V1.2 §8.1: per-school trainer assignment is retired (BDEs are assigned to trainers instead);
// the Product Manager ('Manager') is no longer an assigner.
export function canAssignTrainerSchools(role?: string | null) {
  return role === 'Admin' || role === 'Super Admin'
}

export function canApproveTrainerSchools(role?: string | null) {
  return (
    role === 'Coordinator' ||
    role === 'Senior Coordinator' ||
    role === 'Admin' ||
    role === 'Super Admin'
  )
}
