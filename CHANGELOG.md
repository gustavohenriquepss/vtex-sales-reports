# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Relatório de vendas por período (faturamento, pedidos, ticket médio; por
  dia/semana/mês; quebras por meio de pagamento e seller).
- Relatório de novos vs. recorrentes com taxa de recompra e aviso explícito da
  janela de ~24 meses da Orders API.
- Relatório de top produtos com curva ABC por receita, agrupado por `productId`.
- Relatório de efetividade de promoções (desconto total, receita bruta/líquida,
  % médio de desconto).
- Camada de dados com fatiamento recursivo de datas para contornar o teto de
  3.000 pedidos por consulta da List Orders.
- Recorte de vendas configurável: bruto / líquido / todos (filtro por exclusão,
  robusto a status customizados).
- Exportação CSV client-side em todos os relatórios.
- i18n pt/en.
