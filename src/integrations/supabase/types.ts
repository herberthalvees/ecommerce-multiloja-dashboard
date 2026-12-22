export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ads_campanha_config_hist: {
        Row: {
          campaign_id: number
          coletado_em: string
          dia: string
          item_ids: number[]
          loja_id: number
          metodo_lance: string | null
          nome: string | null
          orcamento_tipo: string | null
          orcamento_valor: number | null
          roas_alvo: number | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_id: number
          coletado_em?: string
          dia: string
          item_ids?: number[]
          loja_id: number
          metodo_lance?: string | null
          nome?: string | null
          orcamento_tipo?: string | null
          orcamento_valor?: number | null
          roas_alvo?: number | null
          status?: string | null
        }
        Update: {
          campaign_id?: number
          coletado_em?: string
          dia?: string
          item_ids?: number[]
          loja_id?: number
          metodo_lance?: string | null
          nome?: string | null
          orcamento_tipo?: string | null
          orcamento_valor?: number | null
          roas_alvo?: number | null
          status?: string | null
        }
        Relationships: []
      }
      ads_campanhas: {
        Row: {
          campaign_id: number
          cliques: number | null
          created_at: string
          ctr: number | null
          data: string
          id: number
          impressoes: number | null
          investimento: number | null
          item_id: number | null
          loja_id: number
          nome: string | null
          payload: Json | null
          pedidos: number | null
          receita: number | null
          roas: number | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_id: number
          cliques?: number | null
          created_at?: string
          ctr?: number | null
          data: string
          id?: number
          impressoes?: number | null
          investimento?: number | null
          item_id?: number | null
          loja_id: number
          nome?: string | null
          payload?: Json | null
          pedidos?: number | null
          receita?: number | null
          roas?: number | null
          status?: string | null
        }
        Update: {
          campaign_id?: number
          cliques?: number | null
          created_at?: string
          ctr?: number | null
          data?: string
          id?: number
          impressoes?: number | null
          investimento?: number | null
          item_id?: number | null
          loja_id?: number
          nome?: string | null
          payload?: Json | null
          pedidos?: number | null
          receita?: number | null
          roas?: number | null
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ads_campanhas_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      ads_gasto_horario: {
        Row: {
          atualizado_em: string
          data: string
          hora: number
          investimento: number
          loja_id: number
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          data: string
          hora: number
          investimento?: number
          loja_id: number
        }
        Update: {
          atualizado_em?: string
          data?: string
          hora?: number
          investimento?: number
          loja_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "ads_gasto_horario_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      alertas_enviados: {
        Row: {
          chave: string
          created_at: string
          detalhe: Json | null
          enviado: boolean
          erro: string | null
          id: string
          loja_id: number
          tipo: string
        }
        ComputedFields: never
        Insert: {
          chave: string
          created_at?: string
          detalhe?: Json | null
          enviado?: boolean
          erro?: string | null
          id?: string
          loja_id: number
          tipo: string
        }
        Update: {
          chave?: string
          created_at?: string
          detalhe?: Json | null
          enviado?: boolean
          erro?: string | null
          id?: string
          loja_id?: number
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "alertas_enviados_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      avaliacoes: {
        Row: {
          comentario: string | null
          comment_id: number
          comprador: string | null
          created_at: string
          criado_em: string | null
          enviada_em: string | null
          erro: string | null
          item_id: number | null
          loja_id: number
          model_id: number | null
          order_sn: string | null
          payload: Json | null
          produto: string | null
          rating: number | null
          respondida: boolean
          resposta_gerada: string | null
          resposta_shopee: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          comentario?: string | null
          comment_id: number
          comprador?: string | null
          created_at?: string
          criado_em?: string | null
          enviada_em?: string | null
          erro?: string | null
          item_id?: number | null
          loja_id: number
          model_id?: number | null
          order_sn?: string | null
          payload?: Json | null
          produto?: string | null
          rating?: number | null
          respondida?: boolean
          resposta_gerada?: string | null
          resposta_shopee?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          comentario?: string | null
          comment_id?: number
          comprador?: string | null
          created_at?: string
          criado_em?: string | null
          enviada_em?: string | null
          erro?: string | null
          item_id?: number | null
          loja_id?: number
          model_id?: number | null
          order_sn?: string | null
          payload?: Json | null
          produto?: string | null
          rating?: number | null
          respondida?: boolean
          resposta_gerada?: string | null
          resposta_shopee?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "avaliacoes_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      avaliacoes_exemplos: {
        Row: {
          ativo: boolean
          created_at: string
          estrelas: number
          id: string
          texto: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          estrelas: number
          id?: string
          texto: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          estrelas?: number
          id?: string
          texto?: string
          updated_at?: string
        }
        Relationships: []
      }
      carteira_transacoes: {
        Row: {
          comprador: string | null
          created_at: string
          data_transacao: string | null
          descricao: string | null
          fluxo: string | null
          loja_id: number
          order_sn: string | null
          payload: Json | null
          refund_sn: string | null
          saldo_apos: number | null
          status: string | null
          tab_type: string | null
          taxa: number | null
          tipo: string | null
          transaction_id: number
          valor: number | null
          wallet_type: string | null
          withdrawal_id: number | null
          withdrawal_type: string | null
        }
        ComputedFields: never
        Insert: {
          comprador?: string | null
          created_at?: string
          data_transacao?: string | null
          descricao?: string | null
          fluxo?: string | null
          loja_id: number
          order_sn?: string | null
          payload?: Json | null
          refund_sn?: string | null
          saldo_apos?: number | null
          status?: string | null
          tab_type?: string | null
          taxa?: number | null
          tipo?: string | null
          transaction_id: number
          valor?: number | null
          wallet_type?: string | null
          withdrawal_id?: number | null
          withdrawal_type?: string | null
        }
        Update: {
          comprador?: string | null
          created_at?: string
          data_transacao?: string | null
          descricao?: string | null
          fluxo?: string | null
          loja_id?: number
          order_sn?: string | null
          payload?: Json | null
          refund_sn?: string | null
          saldo_apos?: number | null
          status?: string | null
          tab_type?: string | null
          taxa?: number | null
          tipo?: string | null
          transaction_id?: number
          valor?: number | null
          wallet_type?: string | null
          withdrawal_id?: number | null
          withdrawal_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "carteira_transacoes_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_auto_assuntos: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          ordem: number
          quando_usar: string
          resposta: string
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          ordem?: number
          quando_usar: string
          resposta: string
          titulo: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          ordem?: number
          quando_usar?: string
          resposta?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: []
      }
      chat_auto_compat: {
        Row: {
          ativo: boolean
          conversation_id: string | null
          created_at: string
          fonte: string
          id: string
          item_id: number
          loja_id: number
          moto: string
          moto_chave: string | null
          observacao: string | null
          produto: string | null
          serve: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          conversation_id?: string | null
          created_at?: string
          fonte?: string
          id?: string
          item_id: number
          loja_id: number
          moto: string
          moto_chave?: never
          observacao?: string | null
          produto?: string | null
          serve: boolean
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          conversation_id?: string | null
          created_at?: string
          fonte?: string
          id?: string
          item_id?: number
          loja_id?: number
          moto?: string
          moto_chave?: never
          observacao?: string | null
          produto?: string | null
          serve?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      chat_auto_registros: {
        Row: {
          assunto_id: string | null
          assunto_titulo: string | null
          comprador: string | null
          conversation_id: string
          created_at: string
          decisao: string
          erro: string | null
          id: string
          loja_id: number
          mensagem_id: string
          resposta: string | null
          texto_cliente: string | null
        }
        ComputedFields: never
        Insert: {
          assunto_id?: string | null
          assunto_titulo?: string | null
          comprador?: string | null
          conversation_id: string
          created_at?: string
          decisao?: string
          erro?: string | null
          id?: string
          loja_id: number
          mensagem_id: string
          resposta?: string | null
          texto_cliente?: string | null
        }
        Update: {
          assunto_id?: string | null
          assunto_titulo?: string | null
          comprador?: string | null
          conversation_id?: string
          created_at?: string
          decisao?: string
          erro?: string | null
          id?: string
          loja_id?: number
          mensagem_id?: string
          resposta?: string | null
          texto_cliente?: string | null
        }
        Relationships: []
      }
      chat_conhecimento: {
        Row: {
          ativo: boolean
          busca: unknown
          categoria: string | null
          created_at: string
          id: string
          item_id: number | null
          loja_id: number | null
          origem: string
          pergunta: string
          resposta: string
          updated_at: string
          vezes_usada: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          busca?: never
          categoria?: string | null
          created_at?: string
          id?: string
          item_id?: number | null
          loja_id?: number | null
          origem?: string
          pergunta: string
          resposta: string
          updated_at?: string
          vezes_usada?: number
        }
        Update: {
          ativo?: boolean
          busca?: never
          categoria?: string | null
          created_at?: string
          id?: string
          item_id?: number | null
          loja_id?: number | null
          origem?: string
          pergunta?: string
          resposta?: string
          updated_at?: string
          vezes_usada?: number
        }
        Relationships: [
          {
            foreignKeyName: "chat_conhecimento_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_envios: {
        Row: {
          comprador: string | null
          conversation_id: string | null
          created_at: string
          erro: string | null
          id: string
          loja_id: number
          ok: boolean
          origem: string
          texto: string
          to_id: string | null
        }
        ComputedFields: never
        Insert: {
          comprador?: string | null
          conversation_id?: string | null
          created_at?: string
          erro?: string | null
          id?: string
          loja_id: number
          ok?: boolean
          origem?: string
          texto: string
          to_id?: string | null
        }
        Update: {
          comprador?: string | null
          conversation_id?: string | null
          created_at?: string
          erro?: string | null
          id?: string
          loja_id?: number
          ok?: boolean
          origem?: string
          texto?: string
          to_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_envios_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_ia_respostas: {
        Row: {
          aprendida: boolean
          confianca: string
          conhecimento_usado_id: string | null
          conversation_id: string | null
          created_at: string
          enviada_automaticamente: boolean
          id: string
          item_id: number | null
          loja_id: number | null
          pergunta: string
          resposta: string | null
          to_id: string
        }
        ComputedFields: never
        Insert: {
          aprendida?: boolean
          confianca: string
          conhecimento_usado_id?: string | null
          conversation_id?: string | null
          created_at?: string
          enviada_automaticamente?: boolean
          id?: string
          item_id?: number | null
          loja_id?: number | null
          pergunta: string
          resposta?: string | null
          to_id: string
        }
        Update: {
          aprendida?: boolean
          confianca?: string
          conhecimento_usado_id?: string | null
          conversation_id?: string | null
          created_at?: string
          enviada_automaticamente?: boolean
          id?: string
          item_id?: number | null
          loja_id?: number | null
          pergunta?: string
          resposta?: string | null
          to_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_ia_respostas_conhecimento_usado_id_fkey"
            columns: ["conhecimento_usado_id"]
            isOneToOne: false
            referencedRelation: "chat_conhecimento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_ia_respostas_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_respostas_rapidas: {
        Row: {
          ativo: boolean
          corpo: string
          created_at: string
          id: string
          ordem: number
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          corpo: string
          created_at?: string
          id?: string
          ordem?: number
          titulo: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          corpo?: string
          created_at?: string
          id?: string
          ordem?: number
          titulo?: string
          updated_at?: string
        }
        Relationships: []
      }
      chat_termos_proibidos: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          substituir_por: string | null
          termo: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          substituir_por?: string | null
          termo: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          substituir_por?: string | null
          termo?: string
        }
        Relationships: []
      }
      config: {
        Row: {
          aliquota_imposto: number
          avaliacoes_auto_ativo: boolean
          avaliacoes_prompt: string
          avaliacoes_usar_ia: boolean
          chat_auto_ativo: boolean
          chat_auto_compat_ativo: boolean
          chat_auto_regras: string
          eventos: NonNullable<Json>
          id: number
          limite_estoque_baixo: number
          notificacoes_ativas: boolean
          precificacao_imposto_pct: number
          push_chat_ativo: boolean
          push_chat_corpo: string
          push_chat_titulo: string
          push_venda_ativo: boolean
          push_venda_corpo: string
          push_venda_titulo: string
          updated_at: string
          webhook_whatsapp_url: string | null
        }
        ComputedFields: never
        Insert: {
          aliquota_imposto?: number
          avaliacoes_auto_ativo?: boolean
          avaliacoes_prompt?: string
          avaliacoes_usar_ia?: boolean
          chat_auto_ativo?: boolean
          chat_auto_compat_ativo?: boolean
          chat_auto_regras?: string
          eventos?: NonNullable<Json>
          id?: number
          limite_estoque_baixo?: number
          notificacoes_ativas?: boolean
          precificacao_imposto_pct?: number
          push_chat_ativo?: boolean
          push_chat_corpo?: string
          push_chat_titulo?: string
          push_venda_ativo?: boolean
          push_venda_corpo?: string
          push_venda_titulo?: string
          updated_at?: string
          webhook_whatsapp_url?: string | null
        }
        Update: {
          aliquota_imposto?: number
          avaliacoes_auto_ativo?: boolean
          avaliacoes_prompt?: string
          avaliacoes_usar_ia?: boolean
          chat_auto_ativo?: boolean
          chat_auto_compat_ativo?: boolean
          chat_auto_regras?: string
          eventos?: NonNullable<Json>
          id?: number
          limite_estoque_baixo?: number
          notificacoes_ativas?: boolean
          precificacao_imposto_pct?: number
          push_chat_ativo?: boolean
          push_chat_corpo?: string
          push_chat_titulo?: string
          push_venda_ativo?: boolean
          push_venda_corpo?: string
          push_venda_titulo?: string
          updated_at?: string
          webhook_whatsapp_url?: string | null
        }
        Relationships: []
      }
      despesas_fixas: {
        Row: {
          ativa: boolean
          categoria: string | null
          competencia: string | null
          created_at: string
          descricao: string
          id: number
          loja_id: number
          valor: number
        }
        ComputedFields: never
        Insert: {
          ativa?: boolean
          categoria?: string | null
          competencia?: string | null
          created_at?: string
          descricao: string
          id?: number
          loja_id: number
          valor: number
        }
        Update: {
          ativa?: boolean
          categoria?: string | null
          competencia?: string | null
          created_at?: string
          descricao?: string
          id?: number
          loja_id?: number
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "despesas_fixas_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      despesas_variaveis: {
        Row: {
          ativa: boolean
          created_at: string
          descricao: string
          dia_corte_ciclo: number | null
          franquia_pedidos: number | null
          id: number
          loja_id: number
          updated_at: string
          valor_por_pedido: number
        }
        ComputedFields: never
        Insert: {
          ativa?: boolean
          created_at?: string
          descricao: string
          dia_corte_ciclo?: number | null
          franquia_pedidos?: number | null
          id?: number
          loja_id: number
          updated_at?: string
          valor_por_pedido?: number
        }
        Update: {
          ativa?: boolean
          created_at?: string
          descricao?: string
          dia_corte_ciclo?: number | null
          franquia_pedidos?: number | null
          id?: number
          loja_id?: number
          updated_at?: string
          valor_por_pedido?: number
        }
        Relationships: [
          {
            foreignKeyName: "despesas_variaveis_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      dim_produto: {
        Row: {
          atualizado_em: string
          categoria: string | null
          item_id: number
          model_id: number
          produto: string | null
          sku: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          categoria?: string | null
          item_id: number
          model_id?: number
          produto?: string | null
          sku?: string | null
        }
        Update: {
          atualizado_em?: string
          categoria?: string | null
          item_id?: number
          model_id?: number
          produto?: string | null
          sku?: string | null
        }
        Relationships: []
      }
      dre_fechamentos: {
        Row: {
          fechado_em: string
          linhas: NonNullable<Json>
          loja_id: number
          mes: string
        }
        ComputedFields: never
        Insert: {
          fechado_em?: string
          linhas: NonNullable<Json>
          loja_id: number
          mes: string
        }
        Update: {
          fechado_em?: string
          linhas?: NonNullable<Json>
          loja_id?: number
          mes?: string
        }
        Relationships: [
          {
            foreignKeyName: "dre_fechamentos_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_caixa_itens: {
        Row: {
          caixa_id: string
          created_at: string
          estoque_item_id: string
          id: string
          quantidade: number
          sku: string
        }
        ComputedFields: never
        Insert: {
          caixa_id: string
          created_at?: string
          estoque_item_id: string
          id?: string
          quantidade: number
          sku: string
        }
        Update: {
          caixa_id?: string
          created_at?: string
          estoque_item_id?: string
          id?: string
          quantidade?: number
          sku?: string
        }
        Relationships: [
          {
            foreignKeyName: "estoque_caixa_itens_caixa_id_fkey"
            columns: ["caixa_id"]
            isOneToOne: false
            referencedRelation: "estoque_caixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_caixa_itens_estoque_item_id_fkey"
            columns: ["estoque_item_id"]
            isOneToOne: false
            referencedRelation: "estoque_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_caixas: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          nome: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
          updated_at?: string
        }
        Relationships: []
      }
      estoque_historico_limpezas: {
        Row: {
          limpo_em: string
          loja_id: number
        }
        ComputedFields: never
        Insert: {
          limpo_em?: string
          loja_id: number
        }
        Update: {
          limpo_em?: string
          loja_id?: number
        }
        Relationships: []
      }
      estoque_itens: {
        Row: {
          ativo: boolean
          created_at: string
          custo_medio: number | null
          descricao: string | null
          estoque_minimo: number
          id: string
          imagem_url: string | null
          nome: string
          saldo: number
          sku_referencia: string | null
          unidade: string
          unidades_por_caixa: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          custo_medio?: number | null
          descricao?: string | null
          estoque_minimo?: number
          id?: string
          imagem_url?: string | null
          nome: string
          saldo?: number
          sku_referencia?: string | null
          unidade?: string
          unidades_por_caixa?: number | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          custo_medio?: number | null
          descricao?: string | null
          estoque_minimo?: number
          id?: string
          imagem_url?: string | null
          nome?: string
          saldo?: number
          sku_referencia?: string | null
          unidade?: string
          unidades_por_caixa?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      estoque_movimentos: {
        Row: {
          created_at: string
          custo_medio_apos: number | null
          custo_total: number | null
          custo_unitario: number | null
          estoque_item_id: string
          id: string
          item_id: number | null
          loja_id: number | null
          marketplace: string | null
          model_id: number | null
          observacao: string | null
          order_sn: string | null
          origem: string
          quantidade: number
          saldo_apos: number | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          custo_medio_apos?: number | null
          custo_total?: number | null
          custo_unitario?: number | null
          estoque_item_id: string
          id?: string
          item_id?: number | null
          loja_id?: number | null
          marketplace?: string | null
          model_id?: number | null
          observacao?: string | null
          order_sn?: string | null
          origem?: string
          quantidade: number
          saldo_apos?: number | null
          tipo: string
        }
        Update: {
          created_at?: string
          custo_medio_apos?: number | null
          custo_total?: number | null
          custo_unitario?: number | null
          estoque_item_id?: string
          id?: string
          item_id?: number | null
          loja_id?: number | null
          marketplace?: string | null
          model_id?: number | null
          observacao?: string | null
          order_sn?: string | null
          origem?: string
          quantidade?: number
          saldo_apos?: number | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "estoque_movimentos_estoque_item_id_fkey"
            columns: ["estoque_item_id"]
            isOneToOne: false
            referencedRelation: "estoque_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_vinculos: {
        Row: {
          ativo: boolean
          created_at: string
          estoque_item_id: string
          fator: number
          id: string
          item_id: number
          marketplace: string
          model_id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          estoque_item_id: string
          fator?: number
          id?: string
          item_id: number
          marketplace?: string
          model_id?: number
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          estoque_item_id?: string
          fator?: number
          id?: string
          item_id?: number
          marketplace?: string
          model_id?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estoque_vinculos_estoque_item_id_fkey"
            columns: ["estoque_item_id"]
            isOneToOne: false
            referencedRelation: "estoque_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      eventos_log: {
        Row: {
          assinatura_valida: boolean
          code: number | null
          created_at: string
          erro: string | null
          id: string
          loja_id: number | null
          notificado: boolean
          payload: NonNullable<Json>
          processado: boolean
          shop_id: number | null
          tipo_evento: string | null
        }
        ComputedFields: never
        Insert: {
          assinatura_valida?: boolean
          code?: number | null
          created_at?: string
          erro?: string | null
          id?: string
          loja_id?: number | null
          notificado?: boolean
          payload: NonNullable<Json>
          processado?: boolean
          shop_id?: number | null
          tipo_evento?: string | null
        }
        Update: {
          assinatura_valida?: boolean
          code?: number | null
          created_at?: string
          erro?: string | null
          id?: string
          loja_id?: number | null
          notificado?: boolean
          payload?: NonNullable<Json>
          processado?: boolean
          shop_id?: number | null
          tipo_evento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "eventos_log_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      ia_config: {
        Row: {
          anthropic_api_key: string | null
          ativo: boolean
          ativo_desde: string | null
          historico_importado_em: string | null
          id: number
          modelo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anthropic_api_key?: string | null
          ativo?: boolean
          ativo_desde?: string | null
          historico_importado_em?: string | null
          id?: number
          modelo?: string
          updated_at?: string
        }
        Update: {
          anthropic_api_key?: string | null
          ativo?: boolean
          ativo_desde?: string | null
          historico_importado_em?: string | null
          id?: number
          modelo?: string
          updated_at?: string
        }
        Relationships: []
      }
      ia_conversas: {
        Row: {
          created_at: string
          id: string
          titulo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          titulo?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          titulo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ia_memoria: {
        Row: {
          chave: string
          conteudo: string
          created_at: string
          id: string
          peso: number
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chave: string
          conteudo: string
          created_at?: string
          id?: string
          peso?: number
          tipo?: string
          updated_at?: string
        }
        Update: {
          chave?: string
          conteudo?: string
          created_at?: string
          id?: string
          peso?: number
          tipo?: string
          updated_at?: string
        }
        Relationships: []
      }
      ia_mensagens: {
        Row: {
          conversa_id: string
          created_at: string
          id: string
          msg_id: string | null
          parts: NonNullable<Json>
          role: string
        }
        ComputedFields: never
        Insert: {
          conversa_id: string
          created_at?: string
          id?: string
          msg_id?: string | null
          parts?: NonNullable<Json>
          role: string
        }
        Update: {
          conversa_id?: string
          created_at?: string
          id?: string
          msg_id?: string | null
          parts?: NonNullable<Json>
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "ia_mensagens_conversa_id_fkey"
            columns: ["conversa_id"]
            isOneToOne: false
            referencedRelation: "ia_conversas"
            referencedColumns: ["id"]
          },
        ]
      }
      ia_uso: {
        Row: {
          conversa_id: string | null
          created_at: string
          custo_creditos: number
          id: string
          modelo: string
          passos: number
          tokens_entrada: number
          tokens_raciocinio: number
          tokens_saida: number
        }
        ComputedFields: never
        Insert: {
          conversa_id?: string | null
          created_at?: string
          custo_creditos?: number
          id?: string
          modelo: string
          passos?: number
          tokens_entrada?: number
          tokens_raciocinio?: number
          tokens_saida?: number
        }
        Update: {
          conversa_id?: string | null
          created_at?: string
          custo_creditos?: number
          id?: string
          modelo?: string
          passos?: number
          tokens_entrada?: number
          tokens_raciocinio?: number
          tokens_saida?: number
        }
        Relationships: [
          {
            foreignKeyName: "ia_uso_conversa_id_fkey"
            columns: ["conversa_id"]
            isOneToOne: false
            referencedRelation: "ia_conversas"
            referencedColumns: ["id"]
          },
        ]
      }
      lojas: {
        Row: {
          created_at: string
          id: number
          marketplace: string
          nome: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          marketplace?: string
          nome: string
          status?: string
        }
        Update: {
          created_at?: string
          id?: never
          marketplace?: string
          nome?: string
          status?: string
        }
        Relationships: []
      }
      pedido_itens: {
        Row: {
          created_at: string
          data_criacao_pedido: string | null
          id: number
          item_id: number
          loja_id: number
          marketplace: string
          model_id: number
          order_sn: string
          preco_unitario: number | null
          produto: string | null
          quantidade: number
          receita: number | null
          sku: string | null
          status_pedido: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_criacao_pedido?: string | null
          id?: number
          item_id?: number
          loja_id: number
          marketplace?: string
          model_id?: number
          order_sn: string
          preco_unitario?: number | null
          produto?: string | null
          quantidade?: number
          receita?: number | null
          sku?: string | null
          status_pedido?: string | null
        }
        Update: {
          created_at?: string
          data_criacao_pedido?: string | null
          id?: number
          item_id?: number
          loja_id?: number
          marketplace?: string
          model_id?: number
          order_sn?: string
          preco_unitario?: number | null
          produto?: string | null
          quantidade?: number
          receita?: number | null
          sku?: string | null
          status_pedido?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pedido_itens_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_loja_order_sn_fkey"
            columns: ["loja_id", "order_sn"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["loja_id", "order_sn"]
          },
        ]
      }
      pedidos: {
        Row: {
          comissao: number | null
          comprador_username: string | null
          created_at: string
          data_criacao_pedido: string | null
          data_pagamento: string | null
          escrow_atualizado_em: string | null
          escrow_payload: Json | null
          frete_real: number | null
          frete_rebate: number | null
          id: string
          itens: Json | null
          loja_id: number
          marketplace: string
          moeda: string | null
          nf_emitida_em: string | null
          order_sn: string
          payload: Json | null
          payload_json: Json | null
          qtd_itens: number | null
          status: string | null
          taxa_servico: number | null
          taxa_transacao: number | null
          updated_at: string
          valor_liquido: number | null
          valor_total: number | null
        }
        ComputedFields: never
        Insert: {
          comissao?: number | null
          comprador_username?: string | null
          created_at?: string
          data_criacao_pedido?: string | null
          data_pagamento?: string | null
          escrow_atualizado_em?: string | null
          escrow_payload?: Json | null
          frete_real?: number | null
          frete_rebate?: number | null
          id?: string
          itens?: Json | null
          loja_id: number
          marketplace?: string
          moeda?: string | null
          nf_emitida_em?: string | null
          order_sn: string
          payload?: Json | null
          payload_json?: Json | null
          qtd_itens?: number | null
          status?: string | null
          taxa_servico?: number | null
          taxa_transacao?: number | null
          updated_at?: string
          valor_liquido?: number | null
          valor_total?: number | null
        }
        Update: {
          comissao?: number | null
          comprador_username?: string | null
          created_at?: string
          data_criacao_pedido?: string | null
          data_pagamento?: string | null
          escrow_atualizado_em?: string | null
          escrow_payload?: Json | null
          frete_real?: number | null
          frete_rebate?: number | null
          id?: string
          itens?: Json | null
          loja_id?: number
          marketplace?: string
          moeda?: string | null
          nf_emitida_em?: string | null
          order_sn?: string
          payload?: Json | null
          payload_json?: Json | null
          qtd_itens?: number | null
          status?: string | null
          taxa_servico?: number | null
          taxa_transacao?: number | null
          updated_at?: string
          valor_liquido?: number | null
          valor_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      pedidos_status_eventos: {
        Row: {
          id: number
          loja_id: number
          ocorrido_em: string
          order_sn: string
          status_de: string | null
          status_para: string | null
        }
        ComputedFields: never
        Insert: {
          id?: number
          loja_id: number
          ocorrido_em?: string
          order_sn: string
          status_de?: string | null
          status_para?: string | null
        }
        Update: {
          id?: number
          loja_id?: number
          ocorrido_em?: string
          order_sn?: string
          status_de?: string | null
          status_para?: string | null
        }
        Relationships: []
      }
      produto_custos: {
        Row: {
          created_at: string
          custo_unitario: number
          id: number
          item_id: number
          loja_id: number
          model_id: number
          observacao: string | null
          vigencia_fim: string | null
          vigencia_inicio: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          custo_unitario: number
          id?: number
          item_id: number
          loja_id: number
          model_id?: number
          observacao?: string | null
          vigencia_fim?: string | null
          vigencia_inicio: string
        }
        Update: {
          created_at?: string
          custo_unitario?: number
          id?: number
          item_id?: number
          loja_id?: number
          model_id?: number
          observacao?: string | null
          vigencia_fim?: string | null
          vigencia_inicio?: string
        }
        Relationships: [
          {
            foreignKeyName: "produto_custos_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      produtos: {
        Row: {
          atualizado_em: string
          estoque_disponivel: number | null
          estoque_reservado: number | null
          id: number
          imagem_url: string | null
          item_id: number
          loja_id: number
          marketplace: string
          model_id: number
          preco_atual: number | null
          preco_original: number | null
          produto: string | null
          sku: string | null
          status_item: string | null
          variacao: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          estoque_disponivel?: number | null
          estoque_reservado?: number | null
          id?: number
          imagem_url?: string | null
          item_id: number
          loja_id: number
          marketplace?: string
          model_id?: number
          preco_atual?: number | null
          preco_original?: number | null
          produto?: string | null
          sku?: string | null
          status_item?: string | null
          variacao?: string | null
        }
        Update: {
          atualizado_em?: string
          estoque_disponivel?: number | null
          estoque_reservado?: number | null
          id?: number
          imagem_url?: string | null
          item_id?: number
          loja_id?: number
          marketplace?: string
          model_id?: number
          preco_atual?: number | null
          preco_original?: number | null
          produto?: string | null
          sku?: string | null
          status_item?: string | null
          variacao?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "produtos_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      push_dispositivos: {
        Row: {
          apelido: string | null
          ativo: boolean
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          ultimo_envio_em: string | null
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          apelido?: string | null
          ativo?: boolean
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          ultimo_envio_em?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          apelido?: string | null
          ativo?: boolean
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          ultimo_envio_em?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      push_envios: {
        Row: {
          corpo: string | null
          created_at: string
          dispositivos: number
          erro: string | null
          id: string
          referencia: string | null
          sucesso: number
          tipo: string
          titulo: string
        }
        ComputedFields: never
        Insert: {
          corpo?: string | null
          created_at?: string
          dispositivos?: number
          erro?: string | null
          id?: string
          referencia?: string | null
          sucesso?: number
          tipo: string
          titulo: string
        }
        Update: {
          corpo?: string | null
          created_at?: string
          dispositivos?: number
          erro?: string | null
          id?: string
          referencia?: string | null
          sucesso?: number
          tipo?: string
          titulo?: string
        }
        Relationships: []
      }
      pv_campanhas: {
        Row: {
          agendada_para: string | null
          created_at: string
          cupom_id: string | null
          filtros: NonNullable<Json>
          id: string
          janela_dias: number
          limite_diario: number
          nome: string
          ritmo: number
          status: string
          updated_at: string
          variacoes: string[]
        }
        ComputedFields: never
        Insert: {
          agendada_para?: string | null
          created_at?: string
          cupom_id?: string | null
          filtros?: NonNullable<Json>
          id?: string
          janela_dias?: number
          limite_diario?: number
          nome: string
          ritmo?: number
          status?: string
          updated_at?: string
          variacoes?: string[]
        }
        Update: {
          agendada_para?: string | null
          created_at?: string
          cupom_id?: string | null
          filtros?: NonNullable<Json>
          id?: string
          janela_dias?: number
          limite_diario?: number
          nome?: string
          ritmo?: number
          status?: string
          updated_at?: string
          variacoes?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "pv_campanhas_cupom_id_fkey"
            columns: ["cupom_id"]
            isOneToOne: false
            referencedRelation: "pv_cupons"
            referencedColumns: ["id"]
          },
        ]
      }
      pv_contatos: {
        Row: {
          atualizado_em: string
          comprador_username: string | null
          conversation_id: string | null
          created_at: string
          loja_id: number
          nome: string | null
          to_id: string
          ultima_em: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          comprador_username?: string | null
          conversation_id?: string | null
          created_at?: string
          loja_id: number
          nome?: string | null
          to_id: string
          ultima_em?: string | null
        }
        Update: {
          atualizado_em?: string
          comprador_username?: string | null
          conversation_id?: string | null
          created_at?: string
          loja_id?: number
          nome?: string | null
          to_id?: string
          ultima_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pv_contatos_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      pv_cupons: {
        Row: {
          ativo: boolean
          codigo: string
          created_at: string
          desconto: string | null
          id: string
          observacao: string | null
          pedido_minimo: number | null
          validade: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          codigo: string
          created_at?: string
          desconto?: string | null
          id?: string
          observacao?: string | null
          pedido_minimo?: number | null
          validade?: string | null
        }
        Update: {
          ativo?: boolean
          codigo?: string
          created_at?: string
          desconto?: string | null
          id?: string
          observacao?: string | null
          pedido_minimo?: number | null
          validade?: string | null
        }
        Relationships: []
      }
      pv_envios: {
        Row: {
          campanha_id: string
          comprador: string | null
          conversation_id: string | null
          created_at: string
          enviado_em: string | null
          erro: string | null
          id: string
          produto: string | null
          status: string
          texto: string | null
          to_id: string
        }
        ComputedFields: never
        Insert: {
          campanha_id: string
          comprador?: string | null
          conversation_id?: string | null
          created_at?: string
          enviado_em?: string | null
          erro?: string | null
          id?: string
          produto?: string | null
          status?: string
          texto?: string | null
          to_id: string
        }
        Update: {
          campanha_id?: string
          comprador?: string | null
          conversation_id?: string | null
          created_at?: string
          enviado_em?: string | null
          erro?: string | null
          id?: string
          produto?: string | null
          status?: string
          texto?: string | null
          to_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pv_envios_campanha_id_fkey"
            columns: ["campanha_id"]
            isOneToOne: false
            referencedRelation: "pv_campanhas"
            referencedColumns: ["id"]
          },
        ]
      }
      pv_envios_manuais: {
        Row: {
          comprador: string | null
          conversation_id: string | null
          created_at: string
          erro: string | null
          id: string
          loja_id: number
          ok: boolean
          texto: string
          to_id: string
        }
        ComputedFields: never
        Insert: {
          comprador?: string | null
          conversation_id?: string | null
          created_at?: string
          erro?: string | null
          id?: string
          loja_id: number
          ok?: boolean
          texto: string
          to_id: string
        }
        Update: {
          comprador?: string | null
          conversation_id?: string | null
          created_at?: string
          erro?: string | null
          id?: string
          loja_id?: number
          ok?: boolean
          texto?: string
          to_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pv_envios_manuais_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      pv_optout: {
        Row: {
          comprador_username: string
          created_at: string
          motivo: string | null
        }
        ComputedFields: never
        Insert: {
          comprador_username: string
          created_at?: string
          motivo?: string | null
        }
        Update: {
          comprador_username?: string
          created_at?: string
          motivo?: string | null
        }
        Relationships: []
      }
      resumo_cron_config: {
        Row: {
          base_url: string
          cron_secret: string
          id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_url: string
          cron_secret: string
          id?: number
          updated_at?: string
        }
        Update: {
          base_url?: string
          cron_secret?: string
          id?: number
          updated_at?: string
        }
        Relationships: []
      }
      resumo_horarios: {
        Row: {
          ativo: boolean
          created_at: string
          hora: number
          id: string
          minuto: number
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          hora: number
          id?: string
          minuto?: number
          tipo?: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          hora?: number
          id?: string
          minuto?: number
          tipo?: string
          updated_at?: string
        }
        Relationships: []
      }
      shopee_connection: {
        Row: {
          access_token: string | null
          app_tipo: string
          id: number
          loja_id: number
          partner_id: number | null
          partner_key: string | null
          refresh_token: string | null
          shop_id: number | null
          shop_name: string | null
          status: string
          token_expires_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          app_tipo?: string
          id?: number
          loja_id: number
          partner_id?: number | null
          partner_key?: string | null
          refresh_token?: string | null
          shop_id?: number | null
          shop_name?: string | null
          status?: string
          token_expires_at?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string | null
          app_tipo?: string
          id?: number
          loja_id?: number
          partner_id?: number | null
          partner_key?: string | null
          refresh_token?: string | null
          shop_id?: number | null
          shop_name?: string | null
          status?: string
          token_expires_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shopee_connection_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_log: {
        Row: {
          ate: string | null
          campo: string | null
          created_at: string
          de: string | null
          duracao_ms: number | null
          encontrados: number | null
          erros: Json | null
          gravados: number | null
          id: string
          loja_id: number
          ok: boolean
        }
        ComputedFields: never
        Insert: {
          ate?: string | null
          campo?: string | null
          created_at?: string
          de?: string | null
          duracao_ms?: number | null
          encontrados?: number | null
          erros?: Json | null
          gravados?: number | null
          id?: string
          loja_id: number
          ok?: boolean
        }
        Update: {
          ate?: string | null
          campo?: string | null
          created_at?: string
          de?: string | null
          duracao_ms?: number | null
          encontrados?: number | null
          erros?: Json | null
          gravados?: number | null
          id?: string
          loja_id?: number
          ok?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "sync_log_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      usuarios_papeis: {
        Row: {
          created_at: string
          nome: string | null
          papel: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          nome?: string | null
          papel?: string
          user_id: string
        }
        Update: {
          created_at?: string
          nome?: string | null
          papel?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      ia_ads_diarios: {
        Row: {
          cliques: number | null
          dia: string | null
          impressoes: number | null
          investimento: number | null
          loja_id: number | null
          pedidos: number | null
          receita: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "ads_campanhas_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      ia_ads_produtos: {
        Row: {
          campaign_id: number | null
          cliques: number | null
          dia: string | null
          impressoes: number | null
          investimento: number | null
          item_id: number | null
          loja_id: number | null
          nome: string | null
          pedidos: number | null
          receita: number | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_id?: number | null
          cliques?: number | null
          dia?: never
          impressoes?: number | null
          investimento?: number | null
          item_id?: number | null
          loja_id?: number | null
          nome?: string | null
          pedidos?: number | null
          receita?: number | null
          status?: string | null
        }
        Update: {
          campaign_id?: number | null
          cliques?: number | null
          dia?: never
          impressoes?: number | null
          investimento?: number | null
          item_id?: number | null
          loja_id?: number | null
          nome?: string | null
          pedidos?: number | null
          receita?: number | null
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ads_campanhas_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      pedido_itens_custeado: {
        Row: {
          created_at: string | null
          custo_total: number | null
          custo_vigente: number | null
          data_criacao_pedido: string | null
          id: number | null
          item_id: number | null
          loja_id: number | null
          marketplace: string | null
          model_id: number | null
          order_sn: string | null
          preco_unitario: number | null
          produto: string | null
          quantidade: number | null
          receita: number | null
          sku: string | null
          status_pedido: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "pedido_itens_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_loja_order_sn_fkey"
            columns: ["loja_id", "order_sn"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["loja_id", "order_sn"]
          },
        ]
      }
      shopee_connection_status: {
        Row: {
          app_tipo: string | null
          id: number | null
          loja_id: number | null
          partner_id: number | null
          shop_id: number | null
          shop_name: string | null
          status: string | null
          token_expires_at: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          app_tipo?: string | null
          id?: number | null
          loja_id?: number | null
          partner_id?: number | null
          shop_id?: number | null
          shop_name?: string | null
          status?: string | null
          token_expires_at?: string | null
          updated_at?: string | null
        }
        Update: {
          app_tipo?: string | null
          id?: number | null
          loja_id?: number | null
          partner_id?: number | null
          shop_id?: number | null
          shop_name?: string | null
          status?: string | null
          token_expires_at?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shopee_connection_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_agente_ads_campanha: {
        Row: {
          acos: number | null
          campaign_id: number | null
          cliques: number | null
          conversoes: number | null
          ctr: number | null
          dia: string | null
          impressoes: number | null
          investimento: number | null
          loja_id: number | null
          nome: string | null
          orcamento_diario: number | null
          receita: number | null
          roas: number | null
          status: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "ads_campanhas_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_agente_ads_config: {
        Row: {
          campaign_id: number | null
          coletado_em: string | null
          dia: string | null
          item_ids: number[] | null
          loja_id: number | null
          metodo_lance: string | null
          nome: string | null
          orcamento_tipo: string | null
          orcamento_valor: number | null
          roas_alvo: number | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_id?: number | null
          coletado_em?: string | null
          dia?: string | null
          item_ids?: number[] | null
          loja_id?: number | null
          metodo_lance?: string | null
          nome?: string | null
          orcamento_tipo?: string | null
          orcamento_valor?: number | null
          roas_alvo?: number | null
          status?: string | null
        }
        Update: {
          campaign_id?: number | null
          coletado_em?: string | null
          dia?: string | null
          item_ids?: number[] | null
          loja_id?: number | null
          metodo_lance?: string | null
          nome?: string | null
          orcamento_tipo?: string | null
          orcamento_valor?: number | null
          roas_alvo?: number | null
          status?: string | null
        }
        Relationships: []
      }
      vw_agente_ads_diario: {
        Row: {
          acos: number | null
          cliques: number | null
          ctr: number | null
          dia: string | null
          impressoes: number | null
          investimento: number | null
          loja_id: number | null
          pedidos_ads: number | null
          receita_ads: number | null
          roas: number | null
          tacos: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "ads_campanhas_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_agente_ads_mudancas: {
        Row: {
          campaign_id: number | null
          dia: string | null
          dia_anterior: string | null
          loja_id: number | null
          mudou_orcamento: boolean | null
          mudou_roas_alvo: boolean | null
          mudou_status: boolean | null
          nome: string | null
          orcamento_tipo_anterior: string | null
          orcamento_tipo_novo: string | null
          orcamento_valor_anterior: number | null
          orcamento_valor_novo: number | null
          roas_alvo_anterior: number | null
          roas_alvo_novo: number | null
          status_anterior: string | null
          status_novo: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_agente_produto_diario: {
        Row: {
          custo_vigente_data: number | null
          dia: string | null
          faturamento: number | null
          item_id: number | null
          loja_id: number | null
          lucro: number | null
          model_id: number | null
          produto: string | null
          sku: string | null
          unidades_vendidas: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "pedido_itens_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_agente_produtos: {
        Row: {
          custo_vigente_hoje: number | null
          estoque: number | null
          item_id: number | null
          loja_id: number | null
          margem: number | null
          model_id: number | null
          preco_venda: number | null
          produto: string | null
          roas_alvo: number | null
          roas_minimo: number | null
          sku: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "produtos_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_agente_vendas_diario: {
        Row: {
          cancelados: number | null
          dia: string | null
          faturamento: number | null
          loja_id: number | null
          lucro_com_ads: number | null
          lucro_sem_ads: number | null
          pedidos: number | null
          ticket_medio: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      ads_resumo: {
        Args: { p_ate: string; p_de: string; p_loja_id?: number }
        Returns: {
          acos: number
          investimento: number
          pedidos: number
          receita: number
          roas: number
          tacos: number
        }[]
      }
      ads_totais_periodo: {
        Args: { p_ate: string; p_de: string; p_loja_id?: number }
        Returns: {
          cliques: number
          impressoes: number
          investimento: number
          pedidos: number
          receita: number
        }[]
      }
      agente_ads_diario: {
        Args: { p_fim: string; p_inicio: string }
        Returns: {
          acos: number
          cliques: number
          ctr: number
          dia: string
          impressoes: number
          investimento: number
          loja_id: number
          pedidos_ads: number
          receita_ads: number
          roas: number
          tacos: number
        }[]
      }
      agente_vendas_diario: {
        Args: { p_fim: string; p_inicio: string }
        Returns: {
          cancelados: number
          dia: string
          faturamento: number
          loja_id: number
          lucro_com_ads: number
          lucro_sem_ads: number
          pedidos: number
          ticket_medio: number
        }[]
      }
      analise_margem_sku: {
        Args: { p_ate: string; p_de: string; p_loja_id?: number }
        Returns: {
          custo_atual: number
          custo_periodo: number
          item_id: number
          liquido_unitario: number
          lucro_unitario: number
          margem_pct: number
          model_id: number
          preco_medio: number
          preco_minimo: number
          produto: string
          roas_minimo: number
          situacao: string
          sku: string
          unidades: number
        }[]
      }
      analise_margem_sku_impl: {
        Args: { p_ate: string; p_de: string; p_loja_id?: number }
        Returns: {
          custo_atual: number
          custo_periodo: number
          item_id: number
          liquido_unitario: number
          lucro_unitario: number
          margem_pct: number
          model_id: number
          preco_medio: number
          preco_minimo: number
          produto: string
          roas_minimo: number
          situacao: string
          sku: string
          unidades: number
        }[]
      }
      aplicar_ads: {
        Args: { p_dados: Json; p_loja_id: number }
        Returns: number
      }
      aplicar_carteira: {
        Args: { p_dados: Json; p_loja_id: number }
        Returns: number
      }
      aplicar_escrow: {
        Args: { p_dados: Json; p_loja_id: number }
        Returns: number
      }
      aplicar_produtos: {
        Args: { p_dados: Json; p_loja_id: number }
        Returns: number
      }
      carteira_resumo: {
        Args: { p_ate: string; p_de: string; p_loja_id?: number }
        Returns: {
          em_transito: number
          entradas: number
          pedidos_em_transito: number
          saidas: number
          saldo_atual: number
          saldo_em: string
          saques: number
        }[]
      }
      carteira_resumo_impl: {
        Args: { p_ate: string; p_de: string; p_loja_id?: number }
        Returns: {
          em_transito: number
          entradas: number
          pedidos_em_transito: number
          saidas: number
          saldo_atual: number
          saldo_em: string
          saques: number
        }[]
      }
      contar_pedidos_periodo: {
        Args: { p_ate: string; p_de: string; p_loja_id?: number }
        Returns: number
      }
      dashboard_curva_abc: {
        Args: {
          p_ate: string
          p_de: string
          p_limite: number
          p_loja_id?: number
          p_marketplace?: string
        }
        Returns: {
          acumulado: number
          classe: string
          participacao: number
          produto: string
          receita: number
          sku: string
          unidades: number
        }[]
      }
      dashboard_curva_abc_impl: {
        Args: {
          p_ate: string
          p_de: string
          p_limite?: number
          p_loja_id?: number
          p_marketplace?: string
        }
        Returns: {
          acumulado: number
          classe: string
          participacao: number
          produto: string
          receita: number
          sku: string
          unidades: number
        }[]
      }
      dashboard_kpis: {
        Args: Record<PropertyKey, never>
        Returns: {
          aguardando_envio: number
          faturamento_hoje: number
          faturamento_mes: number
          pedidos_hoje: number
          pedidos_mes: number
        }[]
      }
      dashboard_kpis_impl: {
        Args: Record<PropertyKey, never>
        Returns: {
          aguardando_envio: number
          faturamento_hoje: number
          faturamento_mes: number
          pedidos_hoje: number
          pedidos_mes: number
        }[]
      }
      dashboard_kpis_parcial: {
        Args: {
          p_ate: string
          p_de: string
          p_loja_id?: number
          p_marketplace?: string
          p_minuto_max: number
        }
        Returns: {
          ads_investimento: number
          ads_pct: number
          cobertura_custo: number
          custo_pct: number
          custo_total: number
          faturamento: number
          imposto: number
          imposto_pct: number
          lucro_com_ads: number
          lucro_com_ads_pct: number
          lucro_medio: number
          lucro_sem_ads: number
          lucro_sem_ads_pct: number
          pedidos_cancelados: number
          pedidos_devolvidos: number
          pedidos_validos: number
          taxas: number
          taxas_pct: number
          ticket_medio: number
          unidades: number
          valor_cancelado: number
          valor_devolvido: number
          valor_liquido: number
        }[]
      }
      dashboard_kpis_parcial_impl: {
        Args: {
          p_ate: string
          p_de: string
          p_loja_id?: number
          p_marketplace?: string
          p_minuto_max: number
        }
        Returns: {
          ads_investimento: number
          ads_pct: number
          cobertura_custo: number
          custo_pct: number
          custo_total: number
          faturamento: number
          imposto: number
          imposto_pct: number
          lucro_com_ads: number
          lucro_com_ads_pct: number
          lucro_medio: number
          lucro_sem_ads: number
          lucro_sem_ads_pct: number
          pedidos_cancelados: number
          pedidos_devolvidos: number
          pedidos_validos: number
          taxas: number
          taxas_pct: number
          ticket_medio: number
          unidades: number
          valor_cancelado: number
          valor_devolvido: number
          valor_liquido: number
        }[]
      }
      dashboard_kpis_periodo: {
        Args: {
          p_ate: string
          p_de: string
          p_loja_id?: number
          p_marketplace?: string
        }
        Returns: {
          ads_investimento: number
          ads_pct: number
          cobertura_custo: number
          custo_pct: number
          custo_total: number
          faturamento: number
          imposto: number
          imposto_pct: number
          lucro_com_ads: number
          lucro_com_ads_pct: number
          lucro_medio: number
          lucro_sem_ads: number
          lucro_sem_ads_pct: number
          pedidos_cancelados: number
          pedidos_devolvidos: number
          pedidos_validos: number
          taxas: number
          taxas_pct: number
          ticket_medio: number
          unidades: number
          valor_cancelado: number
          valor_devolvido: number
          valor_liquido: number
        }[]
      }
      dashboard_kpis_periodo_impl: {
        Args: {
          p_ate: string
          p_de: string
          p_loja_id?: number
          p_marketplace?: string
        }
        Returns: {
          ads_investimento: number
          ads_pct: number
          cobertura_custo: number
          custo_pct: number
          custo_total: number
          faturamento: number
          imposto: number
          imposto_pct: number
          lucro_com_ads: number
          lucro_com_ads_pct: number
          lucro_medio: number
          lucro_sem_ads: number
          lucro_sem_ads_pct: number
          pedidos_cancelados: number
          pedidos_devolvidos: number
          pedidos_validos: number
          taxas: number
          taxas_pct: number
          ticket_medio: number
          unidades: number
          valor_cancelado: number
          valor_devolvido: number
          valor_liquido: number
        }[]
      }
      dashboard_produto_kpis_impl: {
        Args: {
          p_ate: string
          p_de: string
          p_item_id: number
          p_loja_id: number
          p_minuto_max: number
        }
        Returns: Json
      }
      dashboard_produto_painel: {
        Args: {
          p_ate: string
          p_de: string
          p_item_id: number
          p_loja_id: number
          p_minuto_max: number
          p_prev_ate: string
          p_prev_de: string
        }
        Returns: Json
      }
      dashboard_produtos_variacoes: {
        Args: { p_ate: string; p_de: string; p_loja_id?: number }
        Returns: {
          ads_investimento: number
          ads_receita: number
          custo: number
          imagem_url: string
          imposto: number
          item_id: number
          loja_id: number
          model_id: number
          pedidos: number
          produto: string
          receita: number
          sku: string
          taxas: number
          unidades: number
          variacao: string
        }[]
      }
      dashboard_serie_diaria: {
        Args: { p_dias: number }
        Returns: {
          dia: string
          faturamento: number
          pedidos: number
        }[]
      }
      dashboard_serie_diaria_impl: {
        Args: { p_dias?: number }
        Returns: {
          dia: string
          faturamento: number
          pedidos: number
        }[]
      }
      dashboard_serie_horaria: {
        Args: {
          p_ate: string
          p_de: string
          p_loja_id?: number
          p_marketplace?: string
        }
        Returns: {
          ads_investimento: number
          faturamento: number
          hora: number
          pedidos: number
          rotulo: string
        }[]
      }
      dashboard_serie_horaria_impl: {
        Args: {
          p_ate: string
          p_de: string
          p_loja_id?: number
          p_marketplace?: string
        }
        Returns: {
          ads_investimento: number
          faturamento: number
          hora: number
          pedidos: number
          rotulo: string
        }[]
      }
      dashboard_serie_periodo: {
        Args: {
          p_ate: string
          p_de: string
          p_loja_id?: number
          p_marketplace?: string
        }
        Returns: {
          faturamento: number
          parcial: boolean
          pedidos: number
          periodo: string
          rotulo: string
        }[]
      }
      dashboard_serie_periodo_impl: {
        Args: {
          p_ate: string
          p_de: string
          p_loja_id?: number
          p_marketplace?: string
        }
        Returns: {
          faturamento: number
          parcial: boolean
          pedidos: number
          periodo: string
          rotulo: string
        }[]
      }
      dashboard_top_produtos: {
        Args: { p_dias: number; p_limite: number }
        Returns: {
          produto: string
          quantidade: number
          receita: number
          sku: string
        }[]
      }
      dashboard_top_produtos_impl: {
        Args: { p_dias?: number; p_limite?: number }
        Returns: {
          produto: string
          quantidade: number
          receita: number
          sku: string
        }[]
      }
      dashboard_top_produtos_periodo: {
        Args: {
          p_ate: string
          p_de: string
          p_limite: number
          p_loja_id?: number
          p_marketplace?: string
        }
        Returns: {
          produto: string
          quantidade: number
          receita: number
          sku: string
        }[]
      }
      dashboard_top_produtos_periodo_impl: {
        Args: {
          p_ate: string
          p_de: string
          p_limite?: number
          p_loja_id?: number
          p_marketplace?: string
        }
        Returns: {
          produto: string
          quantidade: number
          receita: number
          sku: string
        }[]
      }
      dre_fechar_mes: {
        Args: { p_ano: number; p_mes: number }
        Returns: number
      }
      dre_mensal: {
        Args: { p_ano: number; p_loja_id?: number; p_mes: number }
        Returns: {
          ads: number
          ads_pct: number
          cancelamentos: number
          cmv: number
          cmv_pct: number
          despesas_fixas: number
          despesas_fixas_pct: number
          despesas_variaveis: number
          despesas_variaveis_pct: number
          devolucoes: number
          devolucoes_pct: number
          impostos: number
          impostos_pct: number
          lucro_bruto: number
          lucro_bruto_pct: number
          lucro_liquido: number
          lucro_liquido_pct: number
          nao_pagos: number
          receita_bruta: number
          receita_liquida: number
          resultado_operacional: number
          resultado_operacional_pct: number
          taxas_marketplace: number
          taxas_pct: number
        }[]
      }
      dre_mensal_contabil: {
        Args: { p_ano: number; p_loja_id?: number; p_mes: number }
        Returns: {
          ads: number
          ads_pct: number
          cancelamentos: number
          cmv: number
          cmv_pct: number
          despesas_fixas: number
          despesas_fixas_pct: number
          despesas_variaveis: number
          despesas_variaveis_pct: number
          devolucoes: number
          devolucoes_pct: number
          difal: number
          difal_pct: number
          estornos_cmv: number
          estornos_receita: number
          estornos_taxas: number
          fechado: boolean
          fechado_em: string
          impostos: number
          impostos_pct: number
          lucro_bruto: number
          lucro_bruto_pct: number
          lucro_liquido: number
          lucro_liquido_pct: number
          nao_pagos: number
          receita_bruta: number
          receita_liquida: number
          resultado_operacional: number
          resultado_operacional_pct: number
          taxas_marketplace: number
          taxas_pct: number
        }[]
      }
      dre_mensal_impl: {
        Args: { p_ano: number; p_mes: number }
        Returns: {
          ads: number
          ads_pct: number
          cancelamentos: number
          cmv: number
          cmv_pct: number
          despesas_fixas: number
          despesas_fixas_pct: number
          impostos: number
          impostos_pct: number
          lucro_bruto: number
          lucro_bruto_pct: number
          lucro_liquido: number
          lucro_liquido_pct: number
          receita_bruta: number
          receita_liquida: number
          resultado_operacional: number
          resultado_operacional_pct: number
          taxas_marketplace: number
          taxas_pct: number
        }[]
      }
      dre_mensal_vivo: {
        Args: { p_ano: number; p_loja_id?: number; p_mes: number }
        Returns: {
          ads: number
          ads_pct: number
          cancelamentos: number
          cmv: number
          cmv_pct: number
          despesas_fixas: number
          despesas_fixas_pct: number
          despesas_variaveis: number
          despesas_variaveis_pct: number
          devolucoes: number
          devolucoes_pct: number
          impostos: number
          impostos_pct: number
          lucro_bruto: number
          lucro_bruto_pct: number
          lucro_liquido: number
          lucro_liquido_pct: number
          nao_pagos: number
          receita_bruta: number
          receita_liquida: number
          resultado_operacional: number
          resultado_operacional_pct: number
          taxas_marketplace: number
          taxas_pct: number
        }[]
      }
      dre_variaveis_detalhe: {
        Args: { p_ano: number; p_loja_id?: number; p_mes: number }
        Returns: {
          ciclo_fim: string
          ciclo_inicio: string
          descricao: string
          dia_corte_ciclo: number
          franquia_pedidos: number
          id: number
          loja_id: number
          pedidos_base: number
          pedidos_cobrados: number
          valor: number
          valor_por_pedido: number
        }[]
      }
      eh_demo: { Args: Record<PropertyKey, never>; Returns: boolean }
      eh_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      eh_owner_ou_service_role: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      eh_usuario_demo: { Args: { _uid: string }; Returns: boolean }
      estoque_cadastrar_produto: {
        Args: {
          p_fatores?: Json
          p_imagem_url?: string
          p_item_id: number
          p_marketplace: string
          p_nome: string
          p_quantidade?: number
          p_unidades_por_caixa?: number
        }
        Returns: string
      }
      estoque_caixa_salvar: {
        Args: { p_caixa_id: string; p_itens: Json; p_nome: string }
        Returns: string
      }
      estoque_caixas_listar: {
        Args: Record<PropertyKey, never>
        Returns: {
          ativo: boolean
          id: string
          itens: Json
          nome: string
        }[]
      }
      estoque_calcular_custo_medio: {
        Args: {
          p_custo_atual: number
          p_custo_entrada: number
          p_quantidade_entrada: number
          p_saldo_atual: number
        }
        Returns: number
      }
      estoque_custo_atual: {
        Args: { p_estoque_item_id: string }
        Returns: {
          custo_medio: number
          saldo: number
        }[]
      }
      estoque_entrada_caixa: {
        Args: {
          p_caixa_id: string
          p_numero_caixas: number
          p_quantidades?: Json
        }
        Returns: Json
      }
      estoque_entrada_com_custo: {
        Args: {
          p_custo_unitario: number
          p_estoque_item_id: string
          p_observacao?: string
          p_quantidade: number
        }
        Returns: Json
      }
      estoque_historico_limpar: {
        Args: { p_loja_id?: number }
        Returns: undefined
      }
      estoque_historico_vendas: {
        Args: { p_limite?: number; p_loja_id?: number; p_offset?: number }
        Returns: {
          criado_em: string
          direcao: string
          estoque_item_id: string
          id: string
          imagem_url: string
          loja_id: number
          loja_nome: string
          order_sn: string
          origem: string
          produto: string
          quantidade: number
          sku: string
          variacao: string
        }[]
      }
      estoque_listar: {
        Args: Record<PropertyKey, never>
        Returns: {
          ativo: boolean
          descricao: string
          estoque_minimo: number
          id: string
          imagem_url: string
          nome: string
          saldo: number
          unidade: string
          vendidos_30d: number
          vinculos: Json
        }[]
      }
      estoque_listar_v2: {
        Args: Record<PropertyKey, never>
        Returns: {
          ativo: boolean
          descricao: string
          estoque_minimo: number
          id: string
          imagem_url: string
          nome: string
          saldo: number
          unidade: string
          unidades_por_caixa: number
          vendidos_30d: number
          vinculos: Json
        }[]
      }
      estoque_listar_v3: {
        Args: Record<PropertyKey, never>
        Returns: {
          ativo: boolean
          descricao: string
          estoque_minimo: number
          id: string
          imagem_url: string
          nome: string
          saldo: number
          sku_referencia: string
          unidade: string
          unidades_por_caixa: number
          vendidos_30d: number
          vinculos: Json
        }[]
      }
      estoque_movimentar: {
        Args: {
          p_estoque_item_id: string
          p_observacao?: string
          p_quantidade: number
          p_tipo?: string
        }
        Returns: number
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      ia_schema: { Args: Record<PropertyKey, never>; Returns: Json }
      ia_sql: { Args: { consulta: string; limite?: number }; Returns: Json }
      incrementar_conhecimento_uso: {
        Args: { p_id: string }
        Returns: undefined
      }
      pedidos_detalhe: {
        Args: {
          p_ate: string
          p_busca: string
          p_de: string
          p_limite: number
          p_loja_id?: number
          p_marketplace?: string
          p_offset: number
          p_status: string
        }
        Returns: {
          comprador: string
          custo: number
          data_pedido: string
          frete_vendedor: number
          imagem_url: string
          imposto: number
          lucro: number
          margem_pct: number
          order_sn: string
          produto: string
          quantidade: number
          sku: string
          status: string
          tarifa: number
          tem_escrow: boolean
          total_linhas: number
          valor: number
        }[]
      }
      pedidos_detalhe_impl: {
        Args: {
          p_ate: string
          p_busca?: string
          p_de: string
          p_limite?: number
          p_loja_id?: number
          p_marketplace?: string
          p_offset?: number
          p_status?: string
        }
        Returns: {
          comprador: string
          custo: number
          data_pedido: string
          frete_vendedor: number
          imagem_url: string
          imposto: number
          lucro: number
          margem_pct: number
          order_sn: string
          produto: string
          quantidade: number
          sku: string
          status: string
          tarifa: number
          tem_escrow: boolean
          total_linhas: number
          valor: number
        }[]
      }
      pedidos_detalhe_totais: {
        Args: {
          p_ate: string
          p_busca: string
          p_de: string
          p_loja_id?: number
          p_marketplace?: string
          p_status: string
        }
        Returns: {
          custo: number
          frete_vendedor: number
          imposto: number
          linhas: number
          linhas_estimadas: number
          lucro: number
          tarifa: number
          valor: number
        }[]
      }
      pedidos_detalhe_totais_impl: {
        Args: {
          p_ate: string
          p_busca?: string
          p_de: string
          p_loja_id?: number
          p_marketplace?: string
          p_status?: string
        }
        Returns: {
          custo: number
          frete_vendedor: number
          imposto: number
          linhas: number
          linhas_estimadas: number
          lucro: number
          tarifa: number
          valor: number
        }[]
      }
      pedidos_em_transito: {
        Args: { p_loja_id?: number; p_marketplace?: string }
        Returns: {
          cobertura_custo: number
          custo: number
          pedidos: number
          unidades: number
          valor: number
        }[]
      }
      pedidos_em_transito_impl: {
        Args: { p_loja_id?: number; p_marketplace?: string }
        Returns: {
          cobertura_custo: number
          custo: number
          pedidos: number
          unidades: number
          valor: number
        }[]
      }
      pedidos_escrow_pendentes: {
        Args: { p_limite?: number; p_loja_id?: number }
        Returns: {
          order_sn: string
        }[]
      }
      produtos_com_ads: {
        Args: { p_ate: string; p_de: string; p_loja_id?: number }
        Returns: {
          cliques: number
          ctr: number
          impressoes: number
          investimento: number
          item_id: number
          produto: string
          receita_ads: number
          roas: number
        }[]
      }
      produtos_com_giro: {
        Args: {
          p_ate: string
          p_de: string
          p_loja_id?: number
          p_marketplace?: string
        }
        Returns: {
          dias_de_estoque: number
          estoque_disponivel: number
          imagem_url: string
          item_id: number
          media_diaria: number
          model_id: number
          preco_atual: number
          produto: string
          sku: string
          status_item: string
          variacao: string
          vendidos_periodo: number
        }[]
      }
      produtos_com_giro_impl: {
        Args: { p_ate: string; p_de: string; p_loja_id?: number }
        Returns: {
          dias_de_estoque: number
          estoque_disponivel: number
          imagem_url: string
          item_id: number
          media_diaria: number
          model_id: number
          preco_atual: number
          produto: string
          sku: string
          status_item: string
          variacao: string
          vendidos_periodo: number
        }[]
      }
      produtos_devolucoes: {
        Args: {
          p_ate: string
          p_de: string
          p_loja_id?: number
          p_marketplace?: string
        }
        Returns: {
          imagem_url: string
          item_id: number
          model_id: number
          produto: string
          qtd_devolvida: number
          qtd_vendida: number
          sku: string
          taxa_devolucao: number
          valor_devolvido: number
          variacao: string
        }[]
      }
      produtos_giro_ordenado: {
        Args: { p_dias?: number; p_dir?: string; p_sort?: string }
        Returns: {
          custo_unitario: number
          dias_de_estoque: number
          estoque_disponivel: number
          imagem_url: string
          item_id: number
          margem_pct: number
          media_diaria: number
          model_id: number
          preco_atual: number
          produto: string
          sku: string
          status_item: string
          variacao: string
          vendidos_periodo: number
        }[]
      }
      pv_campanha_resultado: { Args: { _campanha: string }; Returns: Json }
      pv_contato_pedidos: {
        Args: { _loja_id: number; _to_id: string }
        Returns: Json
      }
      pv_contatos_lista: {
        Args: {
          _busca?: string
          _direcao?: string
          _janela_dias?: number
          _limite?: number
          _offset?: number
          _ordem?: string
          _so_avaliaram?: boolean
          _so_recorrentes?: boolean
        }
        Returns: Json
      }
      pv_materializar_publico: { Args: { _campanha: string }; Returns: number }
      pv_publico: {
        Args: { _f: Json }
        Returns: {
          comprador: string
          conversation_id: string
          pedidos: number
          to_id: string
          total_gasto: number
          ultimo_em: string
          ultimo_produto: string
          ultimo_ticket: number
        }[]
      }
      pv_publico_preview: { Args: { _f: Json }; Returns: Json }
      registrar_custo: {
        Args: {
          p_custo: number
          p_inicio?: string
          p_item_id: number
          p_loja_id?: number
          p_model_id: number
          p_observacao?: string
        }
        Returns: undefined
      }
      resumo_horarios_aplicar: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      status_disponiveis: {
        Args: Record<PropertyKey, never>
        Returns: {
          pedidos: number
          status: string
        }[]
      }
      taxa_pedido_efetiva: {
        Args: {
          p_comissao: number
          p_data: string
          p_receita: number
          p_taxa_servico: number
          p_taxa_transacao: number
        }
        Returns: number
      }
    }
    Enums: {
      app_role: "admin" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
