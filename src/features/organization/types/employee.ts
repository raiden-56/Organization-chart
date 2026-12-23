/** Shape of the nested sample data in constants/mockData.ts. The app itself uses types/org.ts. */
export interface Employee {
  id: string;
  name: string;
  designation: string;
  email?: string;
  department: string;
  managerId?: string;
  image?: string;
  hasChildren: boolean;
  children?: Employee[];
}
