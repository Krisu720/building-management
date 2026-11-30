export type RoleInput = string | readonly string[] | null | undefined;

export function hasRole(roleValue: RoleInput, target: string): boolean {
  if (!roleValue) return false;
  if (typeof roleValue === 'string') {
    return roleValue.split(',').some((value) => value.trim() === target);
  }
  return roleValue.some((value) => value.trim() === target);
}
