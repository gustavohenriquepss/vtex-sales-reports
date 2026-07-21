/**
 * O `vtex.styleguide` é resolvido pelo react builder da VTEX em tempo de
 * build e não publica tipos no npm — declaramos os componentes usados
 * pelo app como `ComponentType<any>` para o TypeScript aceitar o import.
 */
declare module 'vtex.styleguide' {
  import { ComponentType } from 'react'

  export const Alert: ComponentType<any>
  export const Button: ComponentType<any>
  export const DatePicker: ComponentType<any>
  export const Dropdown: ComponentType<any>
  export const EmptyState: ComponentType<any>
  export const Layout: ComponentType<any>
  export const PageBlock: ComponentType<any>
  export const PageHeader: ComponentType<any>
  export const Spinner: ComponentType<any>
  export const Tab: ComponentType<any>
  export const Table: ComponentType<any>
  export const Tabs: ComponentType<any>
  export const Tag: ComponentType<any>
}
